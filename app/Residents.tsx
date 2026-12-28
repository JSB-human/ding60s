export function Resident({ id, vip = false }: { id: string; vip?: boolean }) {
  const index = id === "porter" ? 0 : vip ? 5 : 1 + Number(id.slice(1)) % 4;
  return <span className="resident" aria-hidden="true"
    style={{ backgroundPosition: (index % 3) * 50 + "% " + Math.floor(index / 3) * 100 + "%" }} />;
}
