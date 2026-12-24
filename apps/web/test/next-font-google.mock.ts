function fontLoader(name: string) {
  return () => ({ className: name, variable: `${name}-var`, style: { fontFamily: name } });
}

export const Prata = fontLoader('Prata');
export const Manrope = fontLoader('Manrope');
export const IBM_Plex_Mono = fontLoader('IBM_Plex_Mono');
