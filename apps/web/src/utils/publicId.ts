/**
 * Whether this can be the ID of a card or board. One from the address bar goes
 * into API paths, where "../" would reach something else.
 */
export const isPublicId = (value: string | null | undefined): value is string =>
  !!value && /^[0-9a-z]{12}$/i.test(value);
