export function secureRollDie(sides: number): number {
  if (!Number.isInteger(sides) || sides < 2 || sides > 100) throw new Error("Invalid die size.");
  const limit = Math.floor(0x1_0000_0000 / sides) * sides;
  const values = new Uint32Array(1);
  do crypto.getRandomValues(values);
  while (values[0] >= limit);
  return (values[0] % sides) + 1;
}
