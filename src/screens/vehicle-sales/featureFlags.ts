// Vehicle Sales feature flags read at build time. Every flag is OFF unless
// set to exactly "true" in the frontend environment (.env / build settings).
//
// VITE_VS_ELT_FORMS — ELT print forms and their letterhead settings (doc 25,
//   Phase A). Off: the Letterhead & Terms screen is not in the registry (no
//   navigation, route or Home tile) and the existing print screens are unchanged.

export const ELT_FORMS_ENABLED = import.meta.env.VITE_VS_ELT_FORMS === "true";
