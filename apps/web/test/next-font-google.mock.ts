function fontLoader(name: string) {
  return () => ({ className: name, variable: `${name}-var`, style: { fontFamily: name } });
}

export const Hanken_Grotesk = fontLoader('Hanken_Grotesk');
export const IBM_Plex_Mono = fontLoader('IBM_Plex_Mono');
