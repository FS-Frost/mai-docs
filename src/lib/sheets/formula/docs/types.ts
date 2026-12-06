// Function documentation (help card and suggestions), in English and Spanish.
// Key = the function's Excel/Sheets name (dotted when it has a dot: STDEV.S). Example = canonical formula (English
// names, "," between arguments), shown in the UI language.

/** [name EN, name ES, description EN, description ES, flags]: "?" optional, "+" repeatable (with the args after it). */
export type ArgDoc = [string, string, string, string, ('?' | '+' | '?+')?];
/** [summary EN, summary ES, example, args] */
export type FnDoc = [string, string, string, ArgDoc[]];
export type DocTable = Record<string, FnDoc>;
