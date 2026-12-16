export function PageHead({ eyebrow, title, lede }: { eyebrow: string; title: React.ReactNode; lede?: React.ReactNode }) {
  return (
    <div className="page-head">
      <span className="eyebrow amber">{eyebrow}</span>
      <h1 className="h1">{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </div>
  );
}
