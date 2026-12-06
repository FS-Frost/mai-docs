// Text, logic, information, lookup and arrays.
import type { ArgDoc, DocTable } from './types.ts';

const text: ArgDoc = ['text', 'texto', 'Text or cell with text.', 'Texto o celda con texto.'];
const value: ArgDoc = ['value', 'valor', 'Value or cell to check.', 'Valor o celda que se comprueba.'];
const arr: ArgDoc = ['array', 'matriz', 'Range or array.', 'Rango o matriz.'];
const is = (en: string, es: string, ex: string): DocTable[string] => [en, es, ex, [value]];

export const TEXT_LOGIC: DocTable = {
	// ---------- Text ----------
	CHAR: ['Character for a code (Windows-1252 / Unicode).', 'Carácter de un código (Windows-1252 / Unicode).', 'CHAR(65)', [['number', 'número', 'Code from 1 to 255.', 'Código de 1 a 255.']]],
	CLEAN: ['Removes non-printable characters.', 'Quita los caracteres no imprimibles.', 'CLEAN(A2)', [text]],
	CODE: ['Code of the first character.', 'Código del primer carácter.', 'CODE("A")', [text]],
	CONCAT: ['Joins texts and ranges.', 'Une textos y rangos.', 'CONCAT(A2," ",B2)', [['text1', 'texto1', 'First text or range.', 'Primer texto o rango.'], ['text2', 'texto2', 'More texts or ranges.', 'Más textos o rangos.', '?+']]],
	CONCATENATE: ['Joins texts (use CONCAT or & for ranges).', 'Une textos (usa CONCAT o & para rangos).', 'CONCATENATE(A2," ",B2)', [['text1', 'texto1', 'First text.', 'Primer texto.'], ['text2', 'texto2', 'More texts.', 'Más textos.', '?+']]],
	DOLLAR: ['Number as currency text.', 'Número como texto con formato de moneda.', 'DOLLAR(1234.567,2)', [['number', 'número', 'Number to format.', 'Número que se formatea.'], ['decimals', 'decimales', 'Decimal places; 2 by default.', 'Decimales; 2 por defecto.', '?']]],
	EXACT: ['TRUE if two texts are identical (case-sensitive).', 'VERDADERO si dos textos son idénticos (distingue mayúsculas).', 'EXACT(A2,B2)', [['text1', 'texto1', 'First text.', 'Primer texto.'], ['text2', 'texto2', 'Second text.', 'Segundo texto.']]],
	FIND: [
		'Position of a text inside another (case-sensitive).',
		'Posición de un texto dentro de otro (distingue mayúsculas).',
		'FIND("@",A2)',
		[['find_text', 'texto_buscado', 'Text to look for.', 'Texto que se busca.'], ['within_text', 'dentro_del_texto', 'Text to search in.', 'Texto en el que se busca.'], ['start_num', 'núm_inicial', 'Position to start at; 1 by default.', 'Posición desde la que se busca; 1 por defecto.', '?']]
	],
	FIXED: ['Number as text with fixed decimals.', 'Número como texto con decimales fijos.', 'FIXED(1234.567,1)', [['number', 'número', 'Number to format.', 'Número que se formatea.'], ['decimals', 'decimales', 'Decimal places; 2 by default.', 'Decimales; 2 por defecto.', '?'], ['no_commas', 'no_separar_millares', 'TRUE: no thousands separators.', 'VERDADERO: sin separador de miles.', '?']]],
	LEFT: ['First characters of a text.', 'Los primeros caracteres de un texto.', 'LEFT(A2,3)', [text, ['num_chars', 'núm_caracteres', 'How many; 1 by default.', 'Cuántos; 1 por defecto.', '?']]],
	LEN: ['Number of characters of a text.', 'Número de caracteres de un texto.', 'LEN(A2)', [text]],
	LOWER: ['Text in lowercase.', 'Texto en minúsculas.', 'LOWER(A2)', [text]],
	MID: [
		'Characters from the middle of a text.',
		'Caracteres del medio de un texto.',
		'MID(A2,4,2)',
		[text, ['start_num', 'posición_inicial', 'Position of the first character.', 'Posición del primer carácter.'], ['num_chars', 'núm_caracteres', 'How many characters.', 'Cuántos caracteres.']]
	],
	NUMBERVALUE: [
		'Converts text to a number with the given separators.',
		'Convierte texto en número con los separadores indicados.',
		'NUMBERVALUE("1.234,5",",",".")',
		[text, ['decimal_separator', 'separador_decimal', 'Decimal mark used in the text.', 'Signo decimal usado en el texto.', '?'], ['group_separator', 'separador_grupo', 'Thousands separator used in the text.', 'Separador de miles usado en el texto.', '?']]
	],
	PROPER: ['Capitalizes the first letter of each word.', 'Pone en mayúscula la primera letra de cada palabra.', 'PROPER("ana pérez")', [text]],
	REPLACE: [
		'Replaces part of a text by position.',
		'Reemplaza parte de un texto según su posición.',
		'REPLACE(A2,1,3,"XYZ")',
		[['old_text', 'texto_original', 'Text to change.', 'Texto que se cambia.'], ['start_num', 'posición', 'Position where the change starts.', 'Posición donde empieza el cambio.'], ['num_chars', 'núm_caracteres', 'How many characters to replace.', 'Cuántos caracteres se reemplazan.'], ['new_text', 'texto_nuevo', 'Text to put in.', 'Texto que se pone.']]
	],
	REPT: ['Repeats a text a number of times.', 'Repite un texto varias veces.', 'REPT("★",4)', [text, ['number_times', 'núm_veces', 'How many times.', 'Cuántas veces.']]],
	RIGHT: ['Last characters of a text.', 'Los últimos caracteres de un texto.', 'RIGHT(A2,4)', [text, ['num_chars', 'núm_caracteres', 'How many; 1 by default.', 'Cuántos; 1 por defecto.', '?']]],
	SEARCH: [
		'Position of a text inside another (not case-sensitive; ? and * wildcards).',
		'Posición de un texto dentro de otro (no distingue mayúsculas; comodines ? y *).',
		'SEARCH("ana",A2)',
		[['find_text', 'texto_buscado', 'Text to look for.', 'Texto que se busca.'], ['within_text', 'dentro_del_texto', 'Text to search in.', 'Texto en el que se busca.'], ['start_num', 'núm_inicial', 'Position to start at; 1 by default.', 'Posición desde la que se busca; 1 por defecto.', '?']]
	],
	SUBSTITUTE: [
		'Replaces occurrences of a text with another.',
		'Reemplaza las apariciones de un texto por otro.',
		'SUBSTITUTE(A2,"-","/")',
		[text, ['old_text', 'texto_buscado', 'Text to replace.', 'Texto que se reemplaza.'], ['new_text', 'texto_nuevo', 'Replacement.', 'Texto de reemplazo.'], ['instance_num', 'núm_aparición', 'Which occurrence; all by default.', 'Qué aparición; todas por defecto.', '?']]
	],
	T: ['The value if it is text, otherwise empty text.', 'El valor si es texto; si no, texto vacío.', 'T(A2)', [value]],
	TEXT: ['Formats a number as text with a format code.', 'Da formato de texto a un número con un código de formato.', 'TEXT(A2,"dd/mm/yyyy")', [['value', 'valor', 'Number or date to format.', 'Número o fecha que se formatea.'], ['format', 'formato', 'Format code: "0.00", "#,##0", "0%", "yyyy-mm-dd"…', 'Código de formato: "0,00", "#.##0", "0%", "dd/mm/aaaa"…']]],
	TEXTJOIN: [
		'Joins texts and ranges with a delimiter.',
		'Une textos y rangos con un delimitador.',
		'TEXTJOIN(", ",TRUE,A2:A10)',
		[['delimiter', 'delimitador', 'Text placed between items.', 'Texto que se pone entre los elementos.'], ['ignore_empty', 'ignorar_vacías', 'TRUE skips empty cells.', 'VERDADERO omite las celdas vacías.'], ['text1', 'texto1', 'First text or range.', 'Primer texto o rango.'], ['text2', 'texto2', 'More texts or ranges.', 'Más textos o rangos.', '?+']]
	],
	TRIM: ['Removes extra spaces (keeps single spaces between words).', 'Quita los espacios sobrantes (deja uno entre palabras).', 'TRIM(A2)', [text]],
	UNICHAR: ['Character for a Unicode code.', 'Carácter de un código Unicode.', 'UNICHAR(9731)', [['number', 'número', 'Unicode code point.', 'Código Unicode.']]],
	UNICODE: ['Unicode code of the first character.', 'Código Unicode del primer carácter.', 'UNICODE("€")', [text]],
	UPPER: ['Text in uppercase.', 'Texto en mayúsculas.', 'UPPER(A2)', [text]],
	VALUE: ['Converts text that looks like a number to a number.', 'Convierte en número un texto que parece un número.', 'VALUE("12.5")', [text]],

	// ---------- Logic ----------
	AND: ['TRUE if every condition is true.', 'VERDADERO si todas las condiciones son verdaderas.', 'AND(A2>0,B2<100)', [['logical1', 'expresión1', 'First condition.', 'Primera condición.'], ['logical2', 'expresión2', 'More conditions.', 'Más condiciones.', '?+']]],
	FALSE: ['The logical value FALSE.', 'El valor lógico FALSO.', 'FALSE()', []],
	IF: [
		'Returns one value if a condition is true and another if it is false.',
		'Devuelve un valor si una condición es verdadera y otro si es falsa.',
		'IF(B2>=50,"Pass","Fail")',
		[['logical_test', 'expresión_lógica', 'Condition to evaluate.', 'Condición que se evalúa.'], ['value_if_true', 'valor_si_verdadero', 'Result when it is true.', 'Resultado si es verdadera.'], ['value_if_false', 'valor_si_falso', 'Result when it is false; FALSE by default.', 'Resultado si es falsa; FALSO por defecto.', '?']]
	],
	IFERROR: ['A value, or another one if the first is an error.', 'Un valor, u otro si el primero es un error.', 'IFERROR(A2/B2,0)', [['value', 'valor', 'Value or formula to try.', 'Valor o fórmula que se intenta.'], ['value_if_error', 'valor_si_error', 'Result if it is an error.', 'Resultado si es un error.']]],
	IFNA: ['A value, or another one if the first is #N/A.', 'Un valor, u otro si el primero es #N/D.', 'IFNA(VLOOKUP(A2,E2:F50,2,FALSE),"—")', [['value', 'valor', 'Value or formula to try.', 'Valor o fórmula que se intenta.'], ['value_if_na', 'valor_si_nd', 'Result if it is #N/A.', 'Resultado si es #N/D.']]],
	IFS: [
		'Result of the first condition that is true.',
		'El resultado de la primera condición verdadera.',
		'IFS(A2>=90,"A",A2>=70,"B",TRUE,"C")',
		[['condition1', 'condición1', 'First condition.', 'Primera condición.'], ['value1', 'valor1', 'Result if it is true.', 'Resultado si es verdadera.'], ['condition2', 'condición2', 'More condition / result pairs.', 'Más pares de condición y resultado.', '?+'], ['value2', 'valor2', 'Result if it is true.', 'Resultado si es verdadera.', '?']]
	],
	NOT: ['Opposite of a logical value.', 'El contrario de un valor lógico.', 'NOT(A2>10)', [['logical', 'expresión_lógica', 'Condition or logical value.', 'Condición o valor lógico.']]],
	OR: ['TRUE if any condition is true.', 'VERDADERO si alguna condición es verdadera.', 'OR(A2="Yes",B2>100)', [['logical1', 'expresión1', 'First condition.', 'Primera condición.'], ['logical2', 'expresión2', 'More conditions.', 'Más condiciones.', '?+']]],
	SWITCH: [
		'Compares a value with cases and returns the matching result.',
		'Compara un valor con varios casos y devuelve el resultado que coincide.',
		'SWITCH(A2,1,"Low",2,"Mid","High")',
		[['expression', 'expresión', 'Value to compare.', 'Valor que se compara.'], ['case1', 'caso1', 'First value to match.', 'Primer valor que se compara.'], ['value1', 'valor1', 'Result for that case.', 'Resultado de ese caso.'], ['case2', 'caso2', 'More case / result pairs, then an optional default.', 'Más pares de caso y resultado, y un valor por defecto opcional.', '?+'], ['value2', 'valor2', 'Result for that case.', 'Resultado de ese caso.', '?']]
	],
	TRUE: ['The logical value TRUE.', 'El valor lógico VERDADERO.', 'TRUE()', []],
	XOR: ['TRUE if an odd number of conditions is true.', 'VERDADERO si un número impar de condiciones es verdadero.', 'XOR(A2>0,B2>0)', [['logical1', 'expresión1', 'First condition.', 'Primera condición.'], ['logical2', 'expresión2', 'More conditions.', 'Más condiciones.', '?+']]],

	// ---------- Information ----------
	ISBLANK: is('TRUE if the cell is empty.', 'VERDADERO si la celda está vacía.', 'ISBLANK(A2)'),
	ISERR: is('TRUE if the value is an error other than #N/A.', 'VERDADERO si el valor es un error distinto de #N/D.', 'ISERR(A2)'),
	ISERROR: is('TRUE if the value is any error.', 'VERDADERO si el valor es cualquier error.', 'ISERROR(A2/B2)'),
	ISEVEN: is('TRUE if the number is even.', 'VERDADERO si el número es par.', 'ISEVEN(4)'),
	ISLOGICAL: is('TRUE if the value is TRUE or FALSE.', 'VERDADERO si el valor es VERDADERO o FALSO.', 'ISLOGICAL(A2)'),
	ISNA: is('TRUE if the value is #N/A.', 'VERDADERO si el valor es #N/D.', 'ISNA(A2)'),
	ISNONTEXT: is('TRUE if the value is not text.', 'VERDADERO si el valor no es texto.', 'ISNONTEXT(A2)'),
	ISNUMBER: is('TRUE if the value is a number.', 'VERDADERO si el valor es un número.', 'ISNUMBER(A2)'),
	ISODD: is('TRUE if the number is odd.', 'VERDADERO si el número es impar.', 'ISODD(3)'),
	ISREF: is('TRUE if the value is a reference.', 'VERDADERO si el valor es una referencia.', 'ISREF(A2)'),
	ISTEXT: is('TRUE if the value is text.', 'VERDADERO si el valor es texto.', 'ISTEXT(A2)'),
	N: ['Value as a number (text 0, TRUE 1).', 'El valor como número (texto 0, VERDADERO 1).', 'N(A2)', [value]],
	NA: ['The #N/A error ("value not available").', 'El error #N/D ("valor no disponible").', 'NA()', []],
	TYPE: ['Type of a value: 1 number, 2 text, 4 logical, 16 error, 64 array.', 'Tipo de un valor: 1 número, 2 texto, 4 lógico, 16 error, 64 matriz.', 'TYPE(A2)', [value]],

	// ---------- Lookup and reference ----------
	CHOOSE: ['Picks a value from a list by its position.', 'Elige un valor de una lista según su posición.', 'CHOOSE(2,"a","b","c")', [['index', 'índice', 'Position of the value to return (1 = first).', 'Posición del valor que se devuelve (1 = el primero).'], ['choice1', 'opción1', 'First value.', 'Primer valor.'], ['choice2', 'opción2', 'More values.', 'Más valores.', '?+']]],
	CHOOSECOLS: ['Columns of an array, by number.', 'Columnas de una matriz, por número.', 'CHOOSECOLS(A1:D10,1,3)', [arr, ['col_num1', 'núm_col1', 'Column to return (negative counts from the end).', 'Columna que se devuelve (negativo cuenta desde el final).'], ['col_num2', 'núm_col2', 'More columns.', 'Más columnas.', '?+']]],
	CHOOSEROWS: ['Rows of an array, by number.', 'Filas de una matriz, por número.', 'CHOOSEROWS(A1:D10,1,2)', [arr, ['row_num1', 'núm_fila1', 'Row to return (negative counts from the end).', 'Fila que se devuelve (negativo cuenta desde el final).'], ['row_num2', 'núm_fila2', 'More rows.', 'Más filas.', '?+']]],
	COLUMN: ['Column number of a reference (or of this cell).', 'Número de columna de una referencia (o de esta celda).', 'COLUMN(C5)', [['reference', 'referencia', 'Cell; this cell by default.', 'Celda; esta celda por defecto.', '?']]],
	COLUMNS: ['Number of columns of a range.', 'Número de columnas de un rango.', 'COLUMNS(A1:D10)', [arr]],
	DROP: ['An array without its first (or last) rows or columns.', 'Una matriz sin sus primeras (o últimas) filas o columnas.', 'DROP(A1:D10,1)', [arr, ['rows', 'filas', 'Rows to drop (negative from the end).', 'Filas que se quitan (negativo desde el final).'], ['columns', 'columnas', 'Columns to drop.', 'Columnas que se quitan.', '?']]],
	EXPAND: [
		'Grows an array to a size, filling the new cells.',
		'Agranda una matriz hasta un tamaño, rellenando las celdas nuevas.',
		'EXPAND(A1:B2,3,3,0)',
		[arr, ['rows', 'filas', 'Rows of the result.', 'Filas del resultado.'], ['columns', 'columnas', 'Columns of the result.', 'Columnas del resultado.', '?'], ['pad_with', 'rellenar_con', 'Value for the new cells; #N/A by default.', 'Valor de las celdas nuevas; #N/D por defecto.', '?']]
	],
	HLOOKUP: [
		'Looks up a value in the first row and returns one from a row below.',
		'Busca un valor en la primera fila y devuelve uno de una fila inferior.',
		'HLOOKUP("Mar",A1:L3,2,FALSE)',
		[['search_key', 'valor_buscado', 'Value to look for.', 'Valor que se busca.'], ['range', 'rango', 'Table; the first row is searched.', 'Tabla; se busca en la primera fila.'], ['index', 'índice', 'Row of the table to return (1 = first).', 'Fila de la tabla que se devuelve (1 = la primera).'], ['is_sorted', 'está_ordenado', 'FALSE for an exact match (recommended); TRUE for the nearest in a sorted row.', 'FALSO para coincidencia exacta (recomendado); VERDADERO para la más cercana en una fila ordenada.', '?']]
	],
	HSTACK: ['Puts arrays side by side.', 'Junta matrices una al lado de otra.', 'HSTACK(A1:A5,C1:C5)', [['array1', 'matriz1', 'First array.', 'Primera matriz.'], ['array2', 'matriz2', 'More arrays.', 'Más matrices.', '?+']]],
	INDEX: [
		'Value at a row and column of a range.',
		'El valor en una fila y columna de un rango.',
		'INDEX(A1:C10,3,2)',
		[['reference', 'referencia', 'Range or array.', 'Rango o matriz.'], ['row', 'fila', 'Row number in the range.', 'Número de fila en el rango.'], ['column', 'columna', 'Column number in the range.', 'Número de columna en el rango.', '?']]
	],
	LOOKUP: [
		'Looks up a value in a sorted row or column and returns the matching one from another.',
		'Busca un valor en una fila o columna ordenada y devuelve el correspondiente de otra.',
		'LOOKUP(5,A2:A10,B2:B10)',
		[['search_key', 'valor_buscado', 'Value to look for.', 'Valor que se busca.'], ['search_range', 'rango_búsqueda', 'Sorted row or column to search.', 'Fila o columna ordenada en la que se busca.'], ['result_range', 'rango_resultado', 'Where to take the result from.', 'De dónde se toma el resultado.', '?']]
	],
	MATCH: [
		'Position of a value in a row or column.',
		'Posición de un valor en una fila o columna.',
		'MATCH("Ana",A2:A50,0)',
		[['search_key', 'valor_buscado', 'Value to look for.', 'Valor que se busca.'], ['range', 'rango', 'Row or column to search.', 'Fila o columna en la que se busca.'], ['search_type', 'tipo_búsqueda', '0 exact; 1 largest ≤ (sorted ascending, default); -1 smallest ≥ (sorted descending).', '0 exacta; 1 el mayor ≤ (orden ascendente, por defecto); -1 el menor ≥ (orden descendente).', '?']]
	],
	ROW: ['Row number of a reference (or of this cell).', 'Número de fila de una referencia (o de esta celda).', 'ROW(C5)', [['reference', 'referencia', 'Cell; this cell by default.', 'Celda; esta celda por defecto.', '?']]],
	ROWS: ['Number of rows of a range.', 'Número de filas de un rango.', 'ROWS(A1:D10)', [arr]],
	SORT: [
		'Sorts the rows of a range.',
		'Ordena las filas de un rango.',
		'SORT(A2:C20,2,FALSE)',
		[arr, ['sort_column', 'columna_orden', 'Column to sort by; 1 by default.', 'Columna por la que se ordena; 1 por defecto.', '?'], ['is_ascending', 'es_ascendente', 'TRUE ascending (default), FALSE descending.', 'VERDADERO ascendente (por defecto), FALSO descendente.', '?']]
	],
	TAKE: ['The first (or last) rows or columns of an array.', 'Las primeras (o últimas) filas o columnas de una matriz.', 'TAKE(A1:D10,3)', [arr, ['rows', 'filas', 'Rows to keep (negative from the end).', 'Filas que se conservan (negativo desde el final).'], ['columns', 'columnas', 'Columns to keep.', 'Columnas que se conservan.', '?']]],
	TRANSPOSE: ['Swaps the rows and columns of an array.', 'Intercambia las filas y columnas de una matriz.', 'TRANSPOSE(A1:C2)', [arr]],
	UNIQUE: ['Rows of a range without repetitions.', 'Las filas de un rango sin repeticiones.', 'UNIQUE(A2:A50)', [arr, ['by_column', 'por_columna', 'TRUE compares columns instead of rows.', 'VERDADERO compara columnas en vez de filas.', '?'], ['exactly_once', 'aparece_una_vez', 'TRUE returns only the rows that appear once.', 'VERDADERO devuelve solo las filas que aparecen una vez.', '?']]],
	VLOOKUP: [
		'Looks up a value in the first column and returns one from a column to its right.',
		'Busca un valor en la primera columna y devuelve uno de una columna a su derecha.',
		'VLOOKUP(A2,E2:G50,3,FALSE)',
		[['search_key', 'valor_buscado', 'Value to look for.', 'Valor que se busca.'], ['range', 'rango', 'Table; the first column is searched.', 'Tabla; se busca en la primera columna.'], ['index', 'índice', 'Column of the table to return (1 = first).', 'Columna de la tabla que se devuelve (1 = la primera).'], ['is_sorted', 'está_ordenado', 'FALSE for an exact match (recommended); TRUE for the nearest in a sorted column.', 'FALSO para coincidencia exacta (recomendado); VERDADERO para la más cercana en una columna ordenada.', '?']]
	],
	VSTACK: ['Stacks arrays one under another.', 'Apila matrices una debajo de otra.', 'VSTACK(A1:B5,A10:B15)', [['array1', 'matriz1', 'First array.', 'Primera matriz.'], ['array2', 'matriz2', 'More arrays.', 'Más matrices.', '?+']]],
	XLOOKUP: [
		'Looks up a value and returns the matching item from another range, in any direction.',
		'Busca un valor y devuelve el elemento correspondiente de otro rango, en cualquier dirección.',
		'XLOOKUP(A2,E2:E50,G2:G50,"—")',
		[
			['search_key', 'valor_buscado', 'Value to look for.', 'Valor que se busca.'],
			['lookup_range', 'rango_búsqueda', 'Row or column to search.', 'Fila o columna en la que se busca.'],
			['result_range', 'rango_resultado', 'Where to take the result from (same size).', 'De dónde se toma el resultado (mismo tamaño).'],
			['missing_value', 'valor_si_no_existe', 'Result when not found; #N/A by default.', 'Resultado si no se encuentra; #N/D por defecto.', '?'],
			['match_mode', 'modo_coincidencia', '0 exact (default), -1 exact or next smaller, 1 exact or next larger, 2 wildcards.', '0 exacta (por defecto), -1 exacta o siguiente menor, 1 exacta o siguiente mayor, 2 comodines.', '?'],
			['search_mode', 'modo_búsqueda', '1 first to last (default), -1 last to first.', '1 del primero al último (por defecto), -1 del último al primero.', '?']
		]
	]
};
