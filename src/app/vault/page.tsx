import type { Metadata } from "next";
import { Vault } from "@/components/vault/Vault";

export const metadata: Metadata = { title: "Vault" };
export default function Page() {
  return <Vault />;
}
