// Account deletion: the word members type to confirm, shared by the profile card and the API.
export const DELETE_CONFIRMATION = "LÖSCHEN";

export const normaliseConfirmation = (value: string) => value.trim().toLocaleUpperCase("de-CH");
