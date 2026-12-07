/** Only explicit project creation with a named domain may mutate the project registry. */
export function projectCommand(input:string):{name:string;module:string}|null {
  const match=input.trim().match(/^create\s+(?:a\s+)?max[- ](sport|sports|games|media|institute)\s+project\s*:\s*([\s\S]+)$/i);
  if (!match) return null;
  let name=match[2]!.trim();
  if ((name.startsWith('"') && name.endsWith('"')) || (name.startsWith("“") && name.endsWith("”"))) name=name.slice(1,-1).trim();
  if (!name) return null;
  const domain=match[1]!.toLowerCase();
  return {name,module:`max-${domain === "sports" ? "sport" : domain}`};
}
