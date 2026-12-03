// Formula text per UI language, like Google Sheets. Stored formulas (Cell.f, xlsx, engine) are always canonical:
// English names, "." decimals, "," between arguments, arrays {1,2;3,4}. In Spanish the user sees and types
// Google Sheets' Spanish form: SUMA(A1;B1)*1,5, arrays {1\2;3\4}, VERDADERO/FALSO.
// Conversion is token-level and keeps spacing; text in quotes, quoted sheet names and error literals are untouched.
// Function names are accepted in both languages (the UI language wins when a name exists in both).
import type { Locale } from '../../i18n/detect.ts';

/** Canonical (English, Excel/Sheets spelling) → Google Sheets Spanish. Unlisted functions keep their English name. */
export const FN_ES: Record<string, string> = {
	ABS: 'ABS',
	ACOS: 'ACOS',
	AND: 'Y',
	ASIN: 'ASENO',
	ATAN: 'ATAN',
	ATAN2: 'ATAN2',
	AVERAGE: 'PROMEDIO',
	AVERAGEA: 'PROMEDIOA',
	AVERAGEIF: 'PROMEDIO.SI',
	AVERAGEIFS: 'PROMEDIO.SI.CONJUNTO',
	CEILING: 'MULTIPLO.SUPERIOR',
	CHAR: 'CARACTER',
	CHOOSE: 'ELEGIR',
	CLEAN: 'LIMPIAR',
	CODE: 'CODIGO',
	COLUMN: 'COLUMNA',
	COLUMNS: 'COLUMNAS',
	COMBIN: 'COMBINAT',
	CONCATENATE: 'CONCATENAR',
	CORREL: 'COEF.DE.CORREL',
	COS: 'COS',
	COUNT: 'CONTAR',
	COUNTA: 'CONTARA',
	COUNTBLANK: 'CONTAR.BLANCO',
	COUNTIF: 'CONTAR.SI',
	COUNTIFS: 'CONTAR.SI.CONJUNTO',
	DATE: 'FECHA',
	DATEDIF: 'SIFECHA',
	DATEVALUE: 'FECHANUMERO',
	DAY: 'DIA',
	DAYS: 'DIAS',
	DECIMAL: 'CONV.DECIMAL',
	DEGREES: 'GRADOS',
	EDATE: 'FECHA.MES',
	EOMONTH: 'FIN.MES',
	EVEN: 'REDONDEA.PAR',
	EXACT: 'IGUAL',
	FALSE: 'FALSO',
	FIND: 'ENCONTRAR',
	FIXED: 'DECIMAL',
	FLOOR: 'MULTIPLO.INFERIOR',
	FORECAST: 'PRONOSTICO',
	FREQUENCY: 'FRECUENCIA',
	FV: 'VF',
	GCD: 'M.C.D',
	HLOOKUP: 'BUSCARH',
	HOUR: 'HORA',
	IF: 'SI',
	IFERROR: 'SI.ERROR',
	IFNA: 'SI.ND',
	IFS: 'SI.CONJUNTO',
	INDEX: 'INDICE',
	INT: 'ENTERO',
	INTERCEPT: 'INTERSECCION.EJE',
	IPMT: 'PAGOINT',
	IRR: 'TIR',
	ISBLANK: 'ESBLANCO',
	ISERR: 'ESERR',
	ISERROR: 'ESERROR',
	ISEVEN: 'ES.PAR',
	ISLOGICAL: 'ESLOGICO',
	ISNA: 'ESNOD',
	ISNONTEXT: 'ESNOTEXTO',
	ISNUMBER: 'ESNUMERO',
	ISODD: 'ES.IMPAR',
	ISREF: 'ESREF',
	ISTEXT: 'ESTEXTO',
	LARGE: 'K.ESIMO.MAYOR',
	LCM: 'M.C.M',
	LEFT: 'IZQUIERDA',
	LEN: 'LARGO',
	LOOKUP: 'BUSCAR',
	LOWER: 'MINUSC',
	MATCH: 'COINCIDIR',
	MAXIFS: 'MAX.SI.CONJUNTO',
	MEDIAN: 'MEDIANA',
	MID: 'EXTRAE',
	MINIFS: 'MIN.SI.CONJUNTO',
	MINUTE: 'MINUTO',
	MOD: 'RESIDUO',
	'MODE.SNGL': 'MODA.UNO',
	MONTH: 'MES',
	MROUND: 'REDOND.MULT',
	NA: 'NOD',
	NETWORKDAYS: 'DIAS.LAB',
	NOT: 'NO',
	NOW: 'AHORA',
	NPV: 'VNA',
	ODD: 'REDONDEA.IMPAR',
	OR: 'O',
	'PERCENTILE.INC': 'PERCENTIL.INC',
	PERMUT: 'PERMUTACIONES',
	PMT: 'PAGO',
	POWER: 'POTENCIA',
	PPMT: 'PAGOPRIN',
	PRODUCT: 'PRODUCTO',
	PROPER: 'NOMPROPIO',
	PV: 'VA',
	'QUARTILE.INC': 'CUARTIL.INC',
	QUOTIENT: 'COCIENTE',
	RADIANS: 'RADIANES',
	RAND: 'ALEATORIO',
	RANDBETWEEN: 'ALEATORIO.ENTRE',
	'RANK.EQ': 'JERARQUIA.EQV',
	RATE: 'TASA',
	REPLACE: 'REEMPLAZAR',
	REPT: 'REPETIR',
	RIGHT: 'DERECHA',
	ROMAN: 'NUMERO.ROMANO',
	ROUND: 'REDONDEAR',
	ROUNDDOWN: 'REDONDEAR.MENOS',
	ROUNDUP: 'REDONDEAR.MAS',
	ROW: 'FILA',
	ROWS: 'FILAS',
	SEARCH: 'HALLAR',
	SECOND: 'SEGUNDO',
	SIGN: 'SIGNO',
	SIN: 'SENO',
	SLOPE: 'PENDIENTE',
	SMALL: 'K.ESIMO.MENOR',
	SORT: 'ORDENAR',
	SQRT: 'RAIZ',
	'STDEV.P': 'DESVEST.P',
	'STDEV.S': 'DESVEST.M',
	STDEVP: 'DESVESTP',
	SUBSTITUTE: 'SUSTITUIR',
	SUBTOTAL: 'SUBTOTALES',
	SUM: 'SUMA',
	SUMIF: 'SUMAR.SI',
	SUMIFS: 'SUMAR.SI.CONJUNTO',
	SUMPRODUCT: 'SUMAPRODUCTO',
	SUMSQ: 'SUMA.CUADRADOS',
	SWITCH: 'CAMBIAR',
	TAN: 'TAN',
	TEXT: 'TEXTO',
	TEXTJOIN: 'UNIRCADENAS',
	TIME: 'NSHORA',
	TIMEVALUE: 'HORANUMERO',
	TODAY: 'HOY',
	TRANSPOSE: 'TRANSPONER',
	TRIM: 'ESPACIOS',
	TRUE: 'VERDADERO',
	TRUNC: 'TRUNCAR',
	TYPE: 'TIPO',
	UNIQUE: 'UNICOS',
	UPPER: 'MAYUSC',
	VALUE: 'VALOR',
	VLOOKUP: 'BUSCARV',
	WEEKDAY: 'DIASEM',
	WEEKNUM: 'NUM.DE.SEMANA',
	WORKDAY: 'DIA.LAB',
	XLOOKUP: 'BUSCARX',
	XOR: 'XO',
	YEAR: 'AÑO',
	YEARFRAC: 'FRAC.AÑO'
};

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Spanish → canonical; keys without accents too, so DIA and DÍA, AÑO and ANO both work. */
export const FN_FROM_ES: Record<string, string> = {};
for (const [en, es] of Object.entries(FN_ES)) {
	FN_FROM_ES[es] = en;
	FN_FROM_ES[strip(es)] ??= en;
}

/** Function name as shown in `locale`. */
export const fnNameFor = (canonical: string, locale: Locale) => (locale === 'es' ? (FN_ES[canonical.toUpperCase()] ?? canonical.toUpperCase()) : canonical.toUpperCase());

/** Canonical name for a typed name: the UI language wins; the other language is accepted too. */
export function fnCanonical(name: string, locale: Locale, isKnown: (canonical: string) => boolean = () => false): string {
	const up = name.toUpperCase();
	if (locale === 'es') return FN_FROM_ES[up] ?? FN_FROM_ES[strip(up)] ?? up;
	return isKnown(up) || FN_ES[up] ? up : (FN_FROM_ES[up] ?? FN_FROM_ES[strip(up)] ?? up);
}

// ---------- Lexer ----------

type Tok = { k: 'ws' | 'str' | 'sheet' | 'err' | 'num' | 'word' | 'ch'; s: string };
const WORD = /^[A-Za-z_$À-ɏ][A-Za-z0-9_.$À-ɏ]*/;

function lex(src: string, decimal: '.' | ','): Tok[] {
	const out: Tok[] = [];
	const num = decimal === '.' ? /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/ : /^(?:\d+(?:,\d+)?|,\d+)(?:[eE][+-]?\d+)?/;
	let i = 0;
	while (i < src.length) {
		const rest = src.slice(i);
		const ch = src[i];
		let m: RegExpExecArray | null;
		if ((m = /^\s+/.exec(rest))) out.push({ k: 'ws', s: m[0] });
		else if (ch === '"' || ch === "'") {
			// Quoted text or sheet name; doubled quotes escape. An unterminated one runs to the end.
			let j = i + 1;
			while (j < src.length && !(src[j] === ch && src[j + 1] !== ch)) j += src[j] === ch ? 2 : 1;
			out.push({ k: ch === '"' ? 'str' : 'sheet', s: src.slice(i, j + 1) });
			i = j + 1;
			continue;
		} else if ((m = /^#[A-Za-z0-9/]+[!?]?/.exec(rest))) out.push({ k: 'err', s: m[0] });
		else if ((m = num.exec(rest)) && m[0] !== ',') out.push({ k: 'num', s: m[0] });
		else if ((m = WORD.exec(rest))) out.push({ k: 'word', s: m[0] });
		else out.push({ k: 'ch', s: ch });
		i += out[out.length - 1].s.length;
	}
	return out;
}

/** Next non-space token after index i. */
function next(toks: Tok[], i: number) {
	for (let j = i + 1; j < toks.length; j++) if (toks[j].k !== 'ws') return toks[j];
	return undefined;
}

function convert(src: string, from: Locale, to: Locale, isKnown?: (n: string) => boolean): string {
	const toks = lex(src, from === 'es' ? ',' : '.');
	const stack: string[] = [];
	let out = '';
	toks.forEach((t, i) => {
		const top = stack[stack.length - 1];
		if (t.k === 'num') out += from === 'es' ? t.s.replace(',', '.') : to === 'es' ? t.s.replace('.', ',') : t.s;
		else if (t.k === 'word') {
			const nx = next(toks, i);
			if (nx?.s === '(') out += to === 'es' ? fnNameFor(fnCanonical(t.s, from, isKnown), 'es') : fnCanonical(t.s, from, isKnown);
			else if (nx?.s === '!' || nx?.s === ':' || /\d$/.test(t.s)) out += t.s;
			else {
				const up = t.s.toUpperCase();
				const canon = up === 'VERDADERO' ? 'TRUE' : up === 'FALSO' ? 'FALSE' : up === 'TRUE' || up === 'FALSE' ? up : null;
				out += canon ? (to === 'es' ? FN_ES[canon] : canon) : t.s;
			}
		} else if (t.k === 'ch') {
			const c = t.s;
			if (c === '(' || c === '{') stack.push(c);
			else if (c === ')' || c === '}') stack.pop();
			if (from === 'es') {
				// es → canonical: ";" separates arguments (rows inside arrays), "\" separates array columns.
				out += c === ';' && top !== '{' ? ',' : c === '\\' && top === '{' ? ',' : c;
			} else if (to === 'es') {
				// canonical → es
				out += c === ',' ? (top === '{' ? '\\' : ';') : c;
			} else out += c;
		} else out += t.s;
	});
	return out;
}

/** What the user typed (without "=") in `locale` → canonical formula text. In English, Spanish names are accepted. */
export const toCanonical = (src: string, locale: Locale, isKnown?: (n: string) => boolean) => convert(src, locale, 'en', isKnown);

/** Canonical formula text → as shown in `locale`. */
export const fromCanonical = (f: string, locale: Locale) => (locale === 'es' ? convert(f, 'en', 'es') : f);
