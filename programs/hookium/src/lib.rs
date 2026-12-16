//! Hookium: a post-quantum transfer hook for Token-2022.
//!
//! Any Token-2022 mint whose TransferHook extension points at this program
//! gets an optional quantum-safe lock on each token account:
//!
//! * A holder SEALS a token account by storing the hash of a Winternitz
//!   one-time public key (WOTS, SHA-256, w = 16, 67 chains). Hash-based
//!   signatures rely only on the hash function, so Shor's algorithm, which
//!   breaks Ed25519, does not break them.
//! * From then on, Token-2022 calls this hook in every transfer out of that
//!   account and the hook refuses it unless a WOTS signature approved that
//!   exact transfer (destination token account and amount). The wallet's
//!   Ed25519 signature alone is no longer enough to move the tokens.
//! * Each approval reveals one one-time key and commits to the next one, so
//!   the key rotates on every send.
//! * Unsealing also needs a WOTS signature. Unsealed accounts (pools,
//!   exchanges) transfer as normal.
//!
//! Scope, stated plainly: Token-2022 does not call hooks on burns, so a
//! stolen Ed25519 key can still burn sealed tokens (destroy, not steal).
//! SOL and other tokens in the wallet are not covered.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint::ProgramResult,
    msg,
    program::invoke_signed,
    program_error::ProgramError,
    pubkey::Pubkey,
    sysvar::{clock::Clock, rent::Rent, Sysvar},
};
use solana_sha256_hasher::hashv;
use spl_tlv_account_resolution::{account::ExtraAccountMeta, seeds::Seed, state::ExtraAccountMetaList};
use spl_token_2022_interface::{
    extension::{
        transfer_hook::{TransferHook, TransferHookAccount},
        BaseStateWithExtensions, StateWithExtensions,
    },
    state::{Account, Mint},
};
use spl_transfer_hook_interface::instruction::{ExecuteInstruction, TransferHookInstruction};

pub const ID: Pubkey = Pubkey::from_str_const("DoYz4houXSKYbPsFSZB3Nx8wCdrNVFsnfPyEm2G5Eytm");
pub const TOKEN_2022: Pubkey = spl_token_2022_interface::ID;

pub const SEAL_SEED: &[u8] = b"seal";
pub const METAS_SEED: &[u8] = b"extra-account-metas";

pub const IX_INIT: &[u8; 8] = b"hkm_init";
pub const IX_SEAL: &[u8; 8] = b"hkm_seal";
pub const IX_STAGE: &[u8; 8] = b"hkm_stag";
pub const IX_APPROVE: &[u8; 8] = b"hkm_appr";
pub const IX_CANCEL: &[u8; 8] = b"hkm_cncl";
pub const IX_OPEN: &[u8; 8] = b"hkm_open";

// ---------------------------------------------------------------- WOTS
/// Winternitz parameters: n = 32 bytes, w = 16 (4-bit digits),
/// 64 message digits + 3 checksum digits.
pub const N: usize = 32;
pub const W: u8 = 16;
pub const LEN1: usize = 64;
pub const LEN2: usize = 3;
pub const LEN: usize = LEN1 + LEN2;
pub const SIG_LEN: usize = LEN * N; // 2144

pub const DOM_PUB: &[u8] = b"hookium:v1:pub";
pub const DOM_SEND: &[u8] = b"hookium:v1:send";
pub const DOM_OPEN: &[u8] = b"hookium:v1:open";
pub const DOM_PK: &[u8] = b"hookium:v1:pk";

/// One step of a hash chain: F(seed, chain, step, x).
fn step(seed: &[u8; 32], chain: u8, j: u8, x: &[u8; 32]) -> [u8; 32] {
    hashv(&[seed, &[chain, j], x]).to_bytes()
}

/// The 67 base-16 digits signed for a 32-byte message hash.
pub fn digits(h: &[u8; 32]) -> [u8; LEN] {
    let mut d = [0u8; LEN];
    let mut csum: u32 = 0;
    for i in 0..32 {
        d[2 * i] = h[i] >> 4;
        d[2 * i + 1] = h[i] & 15;
    }
    for i in 0..LEN1 {
        csum += (W as u32 - 1) - d[i] as u32;
    }
    d[64] = ((csum >> 8) & 15) as u8;
    d[65] = ((csum >> 4) & 15) as u8;
    d[66] = (csum & 15) as u8;
    d
}

/// Public seed of the one-time key `index` of a sealed token account.
/// `nonce` is chosen by the holder at seal time, so a re-sealed account never
/// reuses a one-time key from an earlier seal.
pub fn pub_seed(token_account: &Pubkey, nonce: &[u8], index: u32) -> [u8; 32] {
    hashv(&[DOM_PUB, token_account.as_ref(), nonce, &index.to_le_bytes()]).to_bytes()
}

/// Rebuilds the public key hash from a signature over `msg_hash`.
pub fn wots_commitment(sig: &[u8], msg_hash: &[u8; 32], seed: &[u8; 32]) -> [u8; 32] {
    let d = digits(msg_hash);
    // Heap, not stack: SBF frames are 4 KB.
    let mut pks = vec![0u8; SIG_LEN];
    for i in 0..LEN {
        let mut x: [u8; 32] = sig[i * N..(i + 1) * N].try_into().unwrap();
        for j in d[i]..(W - 1) {
            x = step(seed, i as u8, j, &x);
        }
        pks[i * N..(i + 1) * N].copy_from_slice(&x);
    }
    let mut parts: Vec<&[u8]> = Vec::with_capacity(LEN + 1);
    parts.push(DOM_PK);
    for i in 0..LEN {
        parts.push(&pks[i * N..(i + 1) * N]);
    }
    hashv(&parts).to_bytes()
}

pub fn send_hash(token: &Pubkey, mint: &Pubkey, dest: &Pubkey, amount: u64, index: u32, next: &[u8; 32]) -> [u8; 32] {
    hashv(&[
        DOM_SEND,
        ID.as_ref(),
        token.as_ref(),
        mint.as_ref(),
        dest.as_ref(),
        &amount.to_le_bytes(),
        &index.to_le_bytes(),
        next,
    ])
    .to_bytes()
}

pub fn open_hash(token: &Pubkey, mint: &Pubkey, recipient: &Pubkey, index: u32) -> [u8; 32] {
    hashv(&[DOM_OPEN, ID.as_ref(), token.as_ref(), mint.as_ref(), recipient.as_ref(), &index.to_le_bytes()]).to_bytes()
}

// ---------------------------------------------------------------- errors

#[repr(u32)]
pub enum HookError {
    NotTransferring = 0x484b_0001,
    WrongMint,
    HookNotSet,
    WrongOwner,
    WrongSeal,
    Sealed,
    BadSignature,
    BadData,
    NoApproval,
}
impl From<HookError> for ProgramError {
    fn from(e: HookError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

// ---------------------------------------------------------------- seal layout

pub const SEAL_DISC: &[u8; 8] = b"hkmseal1";
pub const O_TOKEN: usize = 8;
pub const O_MINT: usize = 40;
pub const O_COMMIT: usize = 72;
pub const O_INDEX: usize = 104;
pub const O_BUMP: usize = 108;
pub const O_ACTIVE: usize = 109;
pub const O_DEST: usize = 112;
pub const O_AMOUNT: usize = 144;
pub const O_SEALED_SLOT: usize = 152;
pub const O_SENDS: usize = 160;
pub const O_LAST_SLOT: usize = 168;
pub const O_SEALED_BY: usize = 176;
pub const O_NONCE: usize = 208;
pub const O_SIG: usize = 240;
pub const SEAL_LEN: usize = O_SIG + SIG_LEN; // 2384

fn rd_u32(d: &[u8], o: usize) -> u32 {
    u32::from_le_bytes(d[o..o + 4].try_into().unwrap())
}
fn rd_u64(d: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(d[o..o + 8].try_into().unwrap())
}
fn rd_32(d: &[u8], o: usize) -> [u8; 32] {
    d[o..o + 32].try_into().unwrap()
}

// ---------------------------------------------------------------- helpers

fn mint_uses_hook(mint: &AccountInfo) -> ProgramResult {
    if mint.owner != &TOKEN_2022 {
        return Err(ProgramError::IncorrectProgramId);
    }
    let data = mint.try_borrow_data()?;
    let m = StateWithExtensions::<Mint>::unpack(&data)?;
    let hook = m.get_extension::<TransferHook>().map_err(|_| HookError::HookNotSet)?;
    let pid: Option<Pubkey> = hook.program_id.into();
    if pid != Some(ID) {
        return Err(HookError::HookNotSet.into());
    }
    Ok(())
}

/// Token account's mint and owner, checked against `mint`.
fn token_owner(ai: &AccountInfo, mint: &Pubkey) -> Result<Pubkey, ProgramError> {
    if ai.owner != &TOKEN_2022 {
        return Err(ProgramError::IncorrectProgramId);
    }
    let data = ai.try_borrow_data()?;
    let acct = StateWithExtensions::<Account>::unpack(&data)?;
    if &acct.base.mint != mint {
        return Err(HookError::WrongMint.into());
    }
    Ok(acct.base.owner)
}

/// Loads a live seal for `token`, checking address, owner and layout.
fn check_seal(seal: &AccountInfo, token: &Pubkey) -> Result<Pubkey, ProgramError> {
    if seal.owner != &ID || seal.data_len() < SEAL_LEN {
        return Err(HookError::WrongSeal.into());
    }
    let d = seal.try_borrow_data()?;
    if &d[0..8] != SEAL_DISC || &d[O_TOKEN..O_TOKEN + 32] != token.as_ref() {
        return Err(HookError::WrongSeal.into());
    }
    let expect = Pubkey::create_program_address(&[SEAL_SEED, token.as_ref(), &[d[O_BUMP]]], &ID)
        .map_err(|_| HookError::WrongSeal)?;
    if seal.key != &expect {
        return Err(HookError::WrongSeal.into());
    }
    Ok(Pubkey::new_from_array(rd_32(&d, O_MINT)))
}

/// Signer must be the token account's current owner.
fn owner_signed(owner: &AccountInfo, token: &AccountInfo, mint: &Pubkey) -> ProgramResult {
    if !owner.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if &token_owner(token, mint)? != owner.key {
        return Err(HookError::WrongOwner.into());
    }
    Ok(())
}

fn write_chunk(d: &mut [u8], data: &[u8]) -> ProgramResult {
    if data.len() < 2 {
        return Err(HookError::BadData.into());
    }
    let off = u16::from_le_bytes([data[0], data[1]]) as usize;
    let bytes = &data[2..];
    if off + bytes.len() > SIG_LEN {
        return Err(HookError::BadData.into());
    }
    d[O_SIG + off..O_SIG + off + bytes.len()].copy_from_slice(bytes);
    Ok(())
}

fn create_pda<'a>(
    payer: &AccountInfo<'a>,
    target: &AccountInfo<'a>,
    system: &AccountInfo<'a>,
    space: usize,
    seeds: &[&[u8]],
) -> ProgramResult {
    let lamports = Rent::get()?.minimum_balance(space).saturating_sub(target.lamports());
    if target.lamports() == 0 {
        invoke_signed(
            &solana_system_interface::instruction::create_account(payer.key, target.key, lamports, space as u64, &ID),
            &[payer.clone(), target.clone(), system.clone()],
            &[seeds],
        )
    } else {
        if lamports > 0 {
            solana_program::program::invoke(
                &solana_system_interface::instruction::transfer(payer.key, target.key, lamports),
                &[payer.clone(), target.clone(), system.clone()],
            )?;
        }
        invoke_signed(
            &solana_system_interface::instruction::allocate(target.key, space as u64),
            &[target.clone(), system.clone()],
            &[seeds],
        )?;
        invoke_signed(
            &solana_system_interface::instruction::assign(target.key, &ID),
            &[target.clone(), system.clone()],
            &[seeds],
        )
    }
}

// ---------------------------------------------------------------- entry

#[cfg(not(feature = "no-entrypoint"))]
solana_program::entrypoint!(process_instruction);

pub fn process_instruction(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if program_id != &ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    if data.len() >= 8 {
        let tag: &[u8; 8] = data[0..8].try_into().unwrap();
        let rest = &data[8..];
        match tag {
            IX_INIT => return init(accounts),
            IX_SEAL => return seal(accounts, rest),
            IX_STAGE => return stage(accounts, rest),
            IX_APPROVE => return approve(accounts, rest),
            IX_CANCEL => return cancel(accounts),
            IX_OPEN => return open(accounts, rest),
            _ => {}
        }
    }
    match TransferHookInstruction::unpack(data)? {
        TransferHookInstruction::Execute { amount } => execute(accounts, amount),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

/// hkm_init: writes the extra account list Token-2022 reads on every
/// transfer of `mint`. Its content is fixed (one account: the source's
/// seal), so anyone may pay for it.
/// accounts: payer (s,w), mint, metas (w), system
fn init(accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let payer = next_account_info(it)?;
    let mint = next_account_info(it)?;
    let metas = next_account_info(it)?;
    let system = next_account_info(it)?;
    if !payer.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    mint_uses_hook(mint)?;
    let (key, bump) = Pubkey::find_program_address(&[METAS_SEED, mint.key.as_ref()], &ID);
    if metas.key != &key {
        return Err(ProgramError::InvalidSeeds);
    }
    if metas.owner == &ID {
        return Err(ProgramError::AccountAlreadyInitialized);
    }
    // Token-2022 passes: 0 source, 1 mint, 2 destination, 3 authority, 4 this list.
    // Extra: 5 seal of the source token account (writable: approvals are used up).
    let extra = [ExtraAccountMeta::new_with_seeds(
        &[Seed::Literal { bytes: SEAL_SEED.to_vec() }, Seed::AccountKey { index: 0 }],
        false,
        true,
    )?];
    let size = ExtraAccountMetaList::size_of(extra.len())?;
    create_pda(payer, metas, system, size, &[METAS_SEED, mint.key.as_ref(), &[bump]])?;
    ExtraAccountMetaList::init::<ExecuteInstruction>(&mut metas.try_borrow_mut_data()?, &extra)?;
    msg!("hookium:init {}", mint.key);
    Ok(())
}

/// Execute: Token-2022 calls this inside every transfer of a Hookium mint.
/// accounts: source, mint, destination, authority, metas, seal (w)
fn execute(accounts: &[AccountInfo], amount: u64) -> ProgramResult {
    let it = &mut accounts.iter();
    let source = next_account_info(it)?;
    let mint = next_account_info(it)?;
    let dest = next_account_info(it)?;
    let _authority = next_account_info(it)?;
    let _metas = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;

    if source.owner != &TOKEN_2022 || mint.owner != &TOKEN_2022 {
        return Err(ProgramError::IncorrectProgramId);
    }
    {
        let data = source.try_borrow_data()?;
        let acct = StateWithExtensions::<Account>::unpack(&data)?;
        if &acct.base.mint != mint.key {
            return Err(HookError::WrongMint.into());
        }
        let ext = acct.get_extension::<TransferHookAccount>()?;
        if !bool::from(ext.transferring) {
            return Err(HookError::NotTransferring.into());
        }
    }
    let (expect, _) = Pubkey::find_program_address(&[SEAL_SEED, source.key.as_ref()], &ID);
    if seal_ai.key != &expect {
        return Err(HookError::WrongSeal.into());
    }
    // Not sealed: an ordinary transfer.
    if seal_ai.owner != &ID || seal_ai.data_len() < SEAL_LEN {
        return Ok(());
    }
    let mut d = seal_ai.try_borrow_mut_data()?;
    if d[O_ACTIVE] != 1 || &d[O_DEST..O_DEST + 32] != dest.key.as_ref() || rd_u64(&d, O_AMOUNT) != amount {
        msg!("hookium:refused {} {}", source.key, amount);
        return Err(HookError::Sealed.into());
    }
    d[O_ACTIVE] = 0;
    let sends = rd_u64(&d, O_SENDS).saturating_add(1);
    d[O_SENDS..O_SENDS + 8].copy_from_slice(&sends.to_le_bytes());
    let slot = Clock::get()?.slot;
    d[O_LAST_SLOT..O_LAST_SLOT + 8].copy_from_slice(&slot.to_le_bytes());
    msg!("hookium:send {} {} {}", source.key, dest.key, amount);
    Ok(())
}

/// hkm_seal: lock a token account behind a one-time key.
/// data: commitment [32] (hash of the first WOTS public key), nonce [32]
/// accounts: owner (s,w), token account, mint, seal (w), system
fn seal(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if data.len() < 64 {
        return Err(HookError::BadData.into());
    }
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let token = next_account_info(it)?;
    let mint = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;
    let system = next_account_info(it)?;
    mint_uses_hook(mint)?;
    owner_signed(owner, token, mint.key)?;
    let (key, bump) = Pubkey::find_program_address(&[SEAL_SEED, token.key.as_ref()], &ID);
    if seal_ai.key != &key {
        return Err(ProgramError::InvalidSeeds);
    }
    if seal_ai.owner == &ID {
        return Err(ProgramError::AccountAlreadyInitialized);
    }
    create_pda(owner, seal_ai, system, SEAL_LEN, &[SEAL_SEED, token.key.as_ref(), &[bump]])?;
    let slot = Clock::get()?.slot;
    let mut d = seal_ai.try_borrow_mut_data()?;
    d[0..8].copy_from_slice(SEAL_DISC);
    d[O_TOKEN..O_TOKEN + 32].copy_from_slice(token.key.as_ref());
    d[O_MINT..O_MINT + 32].copy_from_slice(mint.key.as_ref());
    d[O_COMMIT..O_COMMIT + 32].copy_from_slice(&data[0..32]);
    d[O_INDEX..O_INDEX + 4].copy_from_slice(&0u32.to_le_bytes());
    d[O_BUMP] = bump;
    d[O_SEALED_SLOT..O_SEALED_SLOT + 8].copy_from_slice(&slot.to_le_bytes());
    d[O_LAST_SLOT..O_LAST_SLOT + 8].copy_from_slice(&slot.to_le_bytes());
    d[O_SEALED_BY..O_SEALED_BY + 32].copy_from_slice(owner.key.as_ref());
    d[O_NONCE..O_NONCE + 32].copy_from_slice(&data[32..64]);
    msg!("hookium:seal {}", token.key);
    Ok(())
}

/// hkm_stag: write part of the next one-time signature into the seal
/// (a signature is 2,144 bytes, more than one transaction carries).
/// data: offset u16, bytes
/// accounts: owner (s), token account, seal (w)
fn stage(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let token = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;
    let mint = check_seal(seal_ai, token.key)?;
    owner_signed(owner, token, &mint)?;
    write_chunk(&mut seal_ai.try_borrow_mut_data()?, data)
}

/// hkm_appr: verify a one-time signature that approves one transfer, and
/// rotate to the next key.
/// data: destination [32], amount u64, next commitment [32], offset u16, last bytes
/// accounts: owner (s), token account, seal (w)
fn approve(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if data.len() < 72 {
        return Err(HookError::BadData.into());
    }
    let dest = Pubkey::new_from_array(data[0..32].try_into().unwrap());
    let amount = rd_u64(data, 32);
    let next: [u8; 32] = data[40..72].try_into().unwrap();
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let token = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;
    let mint = check_seal(seal_ai, token.key)?;
    owner_signed(owner, token, &mint)?;
    let mut d = seal_ai.try_borrow_mut_data()?;
    write_chunk(&mut d, &data[72..])?;
    let index = rd_u32(&d, O_INDEX);
    let h = send_hash(token.key, &mint, &dest, amount, index, &next);
    let got = wots_commitment(&d[O_SIG..O_SIG + SIG_LEN], &h, &pub_seed(token.key, &d[O_NONCE..O_NONCE + 32], index));
    if got != rd_32(&d, O_COMMIT) {
        return Err(HookError::BadSignature.into());
    }
    d[O_COMMIT..O_COMMIT + 32].copy_from_slice(&next);
    d[O_INDEX..O_INDEX + 4].copy_from_slice(&(index + 1).to_le_bytes());
    d[O_ACTIVE] = 1;
    d[O_DEST..O_DEST + 32].copy_from_slice(dest.as_ref());
    d[O_AMOUNT..O_AMOUNT + 8].copy_from_slice(&amount.to_le_bytes());
    d[O_SIG..O_SIG + SIG_LEN].fill(0);
    msg!("hookium:approve {} {} {} {}", token.key, index, dest, amount);
    Ok(())
}

/// hkm_cncl: drop an unused approval (it can only ever send to the
/// destination the one-time key signed for).
/// accounts: owner (s), token account, seal (w)
fn cancel(accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let token = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;
    let mint = check_seal(seal_ai, token.key)?;
    owner_signed(owner, token, &mint)?;
    let mut d = seal_ai.try_borrow_mut_data()?;
    if d[O_ACTIVE] != 1 {
        return Err(HookError::NoApproval.into());
    }
    d[O_ACTIVE] = 0;
    msg!("hookium:cancel {}", token.key);
    Ok(())
}

/// hkm_open: unseal with a one-time signature; the seal's rent goes to
/// the recipient the signature names.
/// data: offset u16, last bytes
/// accounts: owner (s), token account, seal (w), recipient (w)
fn open(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let token = next_account_info(it)?;
    let seal_ai = next_account_info(it)?;
    let recipient = next_account_info(it)?;
    let mint = check_seal(seal_ai, token.key)?;
    owner_signed(owner, token, &mint)?;
    {
        let mut d = seal_ai.try_borrow_mut_data()?;
        write_chunk(&mut d, data)?;
        let index = rd_u32(&d, O_INDEX);
        let h = open_hash(token.key, &mint, recipient.key, index);
        let got = wots_commitment(&d[O_SIG..O_SIG + SIG_LEN], &h, &pub_seed(token.key, &d[O_NONCE..O_NONCE + 32], index));
        if got != rd_32(&d, O_COMMIT) {
            return Err(HookError::BadSignature.into());
        }
        d.fill(0);
    }
    let lamports = seal_ai.lamports();
    **seal_ai.try_borrow_mut_lamports()? = 0;
    **recipient.try_borrow_mut_lamports()? =
        recipient.lamports().checked_add(lamports).ok_or(ProgramError::ArithmeticOverflow)?;
    seal_ai.resize(0)?;
    seal_ai.assign(&solana_system_interface::program::ID);
    msg!("hookium:open {}", token.key);
    Ok(())
}
