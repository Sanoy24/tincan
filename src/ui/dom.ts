export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
