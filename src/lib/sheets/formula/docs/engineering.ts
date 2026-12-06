// Engineering: Bessel functions, base conversions, bits, complex numbers.
import type { ArgDoc, DocTable } from './types.ts';

const bx: ArgDoc = ['x', 'x', 'Value at which to evaluate.', 'Valor en el que se evalúa.'];
const order: ArgDoc = ['n', 'n', 'Order of the function (integer ≥ 0).', 'Orden de la función (entero ≥ 0).'];
const places: ArgDoc = ['places', 'posiciones', 'Pads with zeros to this many digits.', 'Rellena con ceros hasta estas cifras.', '?'];
const conv = (from: string, fromEs: string, to: string, toEs: string, ex: string, dec = false): DocTable[string] => [
	`Converts a ${from} number to ${to}.`,
	`Convierte un número ${fromEs} a ${toEs}.`,
	ex,
	dec ? [['number', 'número', `${from[0].toUpperCase()}${from.slice(1)} number (text, up to 10 digits).`, `Número ${fromEs} (texto, hasta 10 cifras).`]] : [['number', 'número', `${from[0].toUpperCase()}${from.slice(1)} number (text, up to 10 digits).`, `Número ${fromEs} (texto, hasta 10 cifras).`], places]
];
const decConv = (to: string, toEs: string, ex: string): DocTable[string] => [`Converts a decimal number to ${to}.`, `Convierte un número decimal a ${toEs}.`, ex, [['number', 'número', 'Decimal integer.', 'Entero decimal.'], places]];
const cx: ArgDoc = ['number', 'número', 'Complex number as text, like "3+4i".', 'Número complejo como texto, como "3+4i".'];
const im = (en: string, es: string, fn: string): DocTable[string] => [en, es, `${fn}("3+4i")`, [cx]];
const bits = (en: string, es: string, ex: string): DocTable[string] => [en, es, ex, [['value1', 'valor1', 'Integer ≥ 0.', 'Entero ≥ 0.'], ['value2', 'valor2', 'Integer ≥ 0.', 'Entero ≥ 0.']]];
const shift = (en: string, es: string, ex: string): DocTable[string] => [en, es, ex, [['value', 'valor', 'Integer ≥ 0.', 'Entero ≥ 0.'], ['shift_amount', 'desplazamiento', 'Bits to shift (negative shifts the other way).', 'Bits que se desplaza (negativo en sentido contrario).']]];

export const ENGINEERING: DocTable = {
	BESSELI: ['Modified Bessel function In(x).', 'Función de Bessel modificada In(x).', 'BESSELI(1.5,1)', [bx, order]],
	BESSELJ: ['Bessel function Jn(x).', 'Función de Bessel Jn(x).', 'BESSELJ(1.9,2)', [bx, order]],
	BESSELK: ['Modified Bessel function Kn(x).', 'Función de Bessel modificada Kn(x).', 'BESSELK(1.5,1)', [bx, order]],
	BESSELY: ['Bessel function Yn(x) (Weber).', 'Función de Bessel Yn(x) (Weber).', 'BESSELY(2.5,1)', [bx, order]],
	BIN2DEC: conv('binary', 'binario', 'decimal', 'decimal', 'BIN2DEC("1100100")', true),
	BIN2HEX: conv('binary', 'binario', 'hexadecimal', 'hexadecimal', 'BIN2HEX("11111011",4)'),
	BIN2OCT: conv('binary', 'binario', 'octal', 'octal', 'BIN2OCT("1001",3)'),
	BITAND: bits('Bitwise AND of two numbers.', 'Y bit a bit de dos números.', 'BITAND(13,25)'),
	BITLSHIFT: shift('Shifts the bits of a number to the left.', 'Desplaza a la izquierda los bits de un número.', 'BITLSHIFT(4,2)'),
	BITOR: bits('Bitwise OR of two numbers.', 'O bit a bit de dos números.', 'BITOR(23,10)'),
	BITRSHIFT: shift('Shifts the bits of a number to the right.', 'Desplaza a la derecha los bits de un número.', 'BITRSHIFT(13,2)'),
	BITXOR: bits('Bitwise exclusive OR of two numbers.', 'O exclusivo bit a bit de dos números.', 'BITXOR(5,3)'),
	COMPLEX: [
		'Builds a complex number from its real and imaginary parts.',
		'Crea un número complejo a partir de sus partes real e imaginaria.',
		'COMPLEX(3,4)',
		[['real_number', 'parte_real', 'Real part.', 'Parte real.'], ['i_number', 'parte_imaginaria', 'Imaginary part.', 'Parte imaginaria.'], ['suffix', 'sufijo', '"i" (default) or "j".', '"i" (por defecto) o "j".', '?']]
	],
	CONVERT: [
		'Converts between units of measurement.',
		'Convierte entre unidades de medida.',
		'CONVERT(100,"km","mi")',
		[['number', 'número', 'Value to convert.', 'Valor que se convierte.'], ['from_unit', 'unidad_origen', 'Unit of the value: "m", "km", "mi", "kg", "lbm", "C", "F", "l", "gal"…', 'Unidad del valor: "m", "km", "mi", "kg", "lbm", "C", "F", "l", "gal"…'], ['to_unit', 'unidad_destino', 'Unit of the result.', 'Unidad del resultado.']]
	],
	DEC2BIN: decConv('binary', 'binario', 'DEC2BIN(9,8)'),
	DEC2HEX: decConv('hexadecimal', 'hexadecimal', 'DEC2HEX(255)'),
	DEC2OCT: decConv('octal', 'octal', 'DEC2OCT(58,3)'),
	DELTA: ['1 if two numbers are equal, otherwise 0.', '1 si dos números son iguales; si no, 0.', 'DELTA(5,4)', [['number1', 'número1', 'First number.', 'Primer número.'], ['number2', 'número2', 'Second number; 0 by default.', 'Segundo número; 0 por defecto.', '?']]],
	ERF: ['Error function between two limits (or from 0).', 'Función de error entre dos límites (o desde 0).', 'ERF(0.745)', [['lower_bound', 'límite_inferior', 'Lower limit (or upper, if it is the only one).', 'Límite inferior (o superior, si es el único).'], ['upper_bound', 'límite_superior', 'Upper limit.', 'Límite superior.', '?']]],
	ERFC: ['Complementary error function.', 'Función de error complementaria.', 'ERFC(1)', [['x', 'x', 'Lower limit of the integral.', 'Límite inferior de la integral.']]],
	GESTEP: ['1 if a number is ≥ a step, otherwise 0.', '1 si un número es ≥ un umbral; si no, 0.', 'GESTEP(5,4)', [['number', 'número', 'Value to test.', 'Valor que se prueba.'], ['step', 'umbral', 'Threshold; 0 by default.', 'Umbral; 0 por defecto.', '?']]],
	HEX2BIN: conv('hexadecimal', 'hexadecimal', 'binary', 'binario', 'HEX2BIN("F",8)'),
	HEX2DEC: conv('hexadecimal', 'hexadecimal', 'decimal', 'decimal', 'HEX2DEC("FF")', true),
	HEX2OCT: conv('hexadecimal', 'hexadecimal', 'octal', 'octal', 'HEX2OCT("F",3)'),
	IMABS: im('Absolute value (modulus) of a complex number.', 'Valor absoluto (módulo) de un número complejo.', 'IMABS'),
	IMAGINARY: im('Imaginary part of a complex number.', 'Parte imaginaria de un número complejo.', 'IMAGINARY'),
	IMARGUMENT: im('Argument (angle in radians) of a complex number.', 'Argumento (ángulo en radianes) de un número complejo.', 'IMARGUMENT'),
	IMCONJUGATE: im('Complex conjugate.', 'Conjugado de un número complejo.', 'IMCONJUGATE'),
	IMCOS: im('Cosine of a complex number.', 'Coseno de un número complejo.', 'IMCOS'),
	IMCOSH: im('Hyperbolic cosine of a complex number.', 'Coseno hiperbólico de un número complejo.', 'IMCOSH'),
	IMCOT: im('Cotangent of a complex number.', 'Cotangente de un número complejo.', 'IMCOT'),
	IMCSC: im('Cosecant of a complex number.', 'Cosecante de un número complejo.', 'IMCSC'),
	IMCSCH: im('Hyperbolic cosecant of a complex number.', 'Cosecante hiperbólica de un número complejo.', 'IMCSCH'),
	IMDIV: ['Quotient of two complex numbers.', 'Cociente de dos números complejos.', 'IMDIV("-238+240i","10+24i")', [['dividend', 'dividendo', 'Complex number to divide.', 'Número complejo que se divide.'], ['divisor', 'divisor', 'Complex number to divide by.', 'Número complejo por el que se divide.']]],
	IMEXP: im('e raised to a complex number.', 'e elevado a un número complejo.', 'IMEXP'),
	IMLN: im('Natural logarithm of a complex number.', 'Logaritmo natural de un número complejo.', 'IMLN'),
	IMLOG10: im('Base-10 logarithm of a complex number.', 'Logaritmo en base 10 de un número complejo.', 'IMLOG10'),
	IMLOG2: im('Base-2 logarithm of a complex number.', 'Logaritmo en base 2 de un número complejo.', 'IMLOG2'),
	IMPOWER: ['A complex number raised to a power.', 'Un número complejo elevado a una potencia.', 'IMPOWER("2+3i",3)', [cx, ['power', 'potencia', 'Power to raise it to.', 'Potencia a la que se eleva.']]],
	IMPRODUCT: ['Product of complex numbers.', 'Producto de números complejos.', 'IMPRODUCT("3+4i","5-3i")', [['number1', 'número1', 'First complex number.', 'Primer número complejo.'], ['number2', 'número2', 'More complex numbers.', 'Más números complejos.', '?+']]],
	IMREAL: im('Real part of a complex number.', 'Parte real de un número complejo.', 'IMREAL'),
	IMSEC: im('Secant of a complex number.', 'Secante de un número complejo.', 'IMSEC'),
	IMSECH: im('Hyperbolic secant of a complex number.', 'Secante hiperbólica de un número complejo.', 'IMSECH'),
	IMSIN: im('Sine of a complex number.', 'Seno de un número complejo.', 'IMSIN'),
	IMSINH: im('Hyperbolic sine of a complex number.', 'Seno hiperbólico de un número complejo.', 'IMSINH'),
	IMSQRT: im('Square root of a complex number.', 'Raíz cuadrada de un número complejo.', 'IMSQRT'),
	IMSUB: ['Difference of two complex numbers.', 'Diferencia de dos números complejos.', 'IMSUB("13+4i","5+3i")', [['number1', 'número1', 'Complex number to subtract from.', 'Número complejo del que se resta.'], ['number2', 'número2', 'Complex number to subtract.', 'Número complejo que se resta.']]],
	IMSUM: ['Sum of complex numbers.', 'Suma de números complejos.', 'IMSUM("3+4i","5-3i")', [['number1', 'número1', 'First complex number.', 'Primer número complejo.'], ['number2', 'número2', 'More complex numbers.', 'Más números complejos.', '?+']]],
	IMTAN: im('Tangent of a complex number.', 'Tangente de un número complejo.', 'IMTAN'),
	OCT2BIN: conv('octal', 'octal', 'binary', 'binario', 'OCT2BIN("3",3)'),
	OCT2DEC: conv('octal', 'octal', 'decimal', 'decimal', 'OCT2DEC("54")', true),
	OCT2HEX: conv('octal', 'octal', 'hexadecimal', 'hexadecimal', 'OCT2HEX("100",4)')
};
