// Math and trigonometry.
import type { DocTable } from './types.ts';

const num: [string, string, string, string] = ['number', 'número', 'The number.', 'El número.'];
const angle: [string, string, string, string] = ['angle', 'ángulo', 'Angle in radians.', 'Ángulo en radianes.'];

export const MATH: DocTable = {
	ABS: ['Absolute value of a number.', 'Valor absoluto de un número.', 'ABS(-4)', [num]],
	ACOS: ['Arccosine of a number, in radians.', 'Arcocoseno de un número, en radianes.', 'ACOS(0.5)', [['number', 'número', 'Cosine of the angle, between -1 and 1.', 'Coseno del ángulo, entre -1 y 1.']]],
	ACOSH: ['Inverse hyperbolic cosine.', 'Coseno hiperbólico inverso.', 'ACOSH(2)', [['number', 'número', 'Number ≥ 1.', 'Número ≥ 1.']]],
	ACOT: ['Arccotangent of a number, in radians.', 'Arcocotangente de un número, en radianes.', 'ACOT(2)', [num]],
	ACOTH: ['Inverse hyperbolic cotangent.', 'Cotangente hiperbólica inversa.', 'ACOTH(3)', [['number', 'número', 'Number whose absolute value is > 1.', 'Número de valor absoluto > 1.']]],
	AGGREGATE: [
		'Aggregate (sum, average, max…) that can ignore errors and hidden rows.',
		'Agregado (suma, promedio, máximo…) que puede ignorar errores y filas ocultas.',
		'AGGREGATE(9,6,A1:A10)',
		[
			['function_num', 'núm_función', '1 AVERAGE, 2 COUNT, 3 COUNTA, 4 MAX, 5 MIN, 6 PRODUCT, 9 SUM, 12 MEDIAN, 14 LARGE, 15 SMALL…', '1 PROMEDIO, 2 CONTAR, 3 CONTARA, 4 MAX, 5 MIN, 6 PRODUCTO, 9 SUMA, 12 MEDIANA, 14 K.ESIMO.MAYOR, 15 K.ESIMO.MENOR…'],
			['options', 'opciones', '0–7: what to ignore (6 = errors).', '0–7: qué ignorar (6 = errores).'],
			['ref1', 'ref1', 'Range to aggregate.', 'Rango que se agrega.'],
			['ref2', 'ref2', 'More ranges, or k for LARGE/SMALL.', 'Más rangos, o k para K.ESIMO.', '?+']
		]
	],
	ARABIC: ['Converts a Roman numeral to a number.', 'Convierte un número romano en número.', 'ARABIC("XIV")', [['roman_numeral', 'número_romano', 'Text with the Roman numeral.', 'Texto con el número romano.']]],
	ASIN: ['Arcsine of a number, in radians.', 'Arcoseno de un número, en radianes.', 'ASIN(0.5)', [['number', 'número', 'Sine of the angle, between -1 and 1.', 'Seno del ángulo, entre -1 y 1.']]],
	ASINH: ['Inverse hyperbolic sine.', 'Seno hiperbólico inverso.', 'ASINH(1)', [num]],
	ATAN: ['Arctangent of a number, in radians.', 'Arcotangente de un número, en radianes.', 'ATAN(1)', [num]],
	ATAN2: ['Angle of the point (x, y) from the x axis, in radians.', 'Ángulo del punto (x, y) respecto del eje x, en radianes.', 'ATAN2(1,1)', [['x', 'x', 'x coordinate.', 'Coordenada x.'], ['y', 'y', 'y coordinate.', 'Coordenada y.']]],
	ATANH: ['Inverse hyperbolic tangent.', 'Tangente hiperbólica inversa.', 'ATANH(0.5)', [['number', 'número', 'Number between -1 and 1.', 'Número entre -1 y 1.']]],
	BASE: [
		'Converts a number to text in another base.',
		'Convierte un número en texto en otra base.',
		'BASE(255,16)',
		[
			['number', 'número', 'Integer ≥ 0.', 'Entero ≥ 0.'],
			['radix', 'base', 'Base, from 2 to 36.', 'Base, de 2 a 36.'],
			['min_length', 'longitud_mín', 'Pads with zeros to this length.', 'Rellena con ceros hasta esta longitud.', '?']
		]
	],
	CEILING: ['Rounds up to the nearest multiple.', 'Redondea hacia arriba al múltiplo más cercano.', 'CEILING(4.3,0.5)', [num, ['significance', 'cifra_significativa', 'Multiple to round to.', 'Múltiplo al que se redondea.', '?']]],
	'CEILING.MATH': [
		'Rounds up to the nearest multiple (mode for negative numbers).',
		'Redondea hacia arriba al múltiplo más cercano (con modo para negativos).',
		'CEILING.MATH(-4.3,1,1)',
		[num, ['significance', 'cifra_significativa', 'Multiple; 1 by default.', 'Múltiplo; 1 por defecto.', '?'], ['mode', 'modo', 'Non-zero: negatives round away from zero.', 'Distinto de 0: los negativos se alejan de cero.', '?']]
	],
	'CEILING.PRECISE': ['Rounds up to the nearest multiple, whatever the sign.', 'Redondea hacia arriba al múltiplo más cercano, sea cual sea el signo.', 'CEILING.PRECISE(4.3,2)', [num, ['significance', 'cifra_significativa', 'Multiple; 1 by default.', 'Múltiplo; 1 por defecto.', '?']]],
	COMBIN: ['Number of combinations without repetition.', 'Número de combinaciones sin repetición.', 'COMBIN(10,3)', [['n', 'n', 'Number of items.', 'Número de elementos.'], ['k', 'k', 'Items in each combination.', 'Elementos en cada combinación.']]],
	COMBINA: ['Number of combinations with repetition.', 'Número de combinaciones con repetición.', 'COMBINA(4,3)', [['n', 'n', 'Number of items.', 'Número de elementos.'], ['k', 'k', 'Items in each combination.', 'Elementos en cada combinación.']]],
	COS: ['Cosine of an angle.', 'Coseno de un ángulo.', 'COS(PI())', [angle]],
	COSH: ['Hyperbolic cosine.', 'Coseno hiperbólico.', 'COSH(1)', [num]],
	COT: ['Cotangent of an angle.', 'Cotangente de un ángulo.', 'COT(1)', [angle]],
	COTH: ['Hyperbolic cotangent.', 'Cotangente hiperbólica.', 'COTH(1)', [num]],
	CSC: ['Cosecant of an angle.', 'Cosecante de un ángulo.', 'CSC(1)', [angle]],
	CSCH: ['Hyperbolic cosecant.', 'Cosecante hiperbólica.', 'CSCH(1)', [num]],
	DECIMAL: ['Converts text in another base to a decimal number.', 'Convierte texto en otra base a número decimal.', 'DECIMAL("FF",16)', [['text', 'texto', 'Digits in that base.', 'Dígitos en esa base.'], ['radix', 'base', 'Base, from 2 to 36.', 'Base, de 2 a 36.']]],
	DEGREES: ['Converts radians to degrees.', 'Convierte radianes en grados.', 'DEGREES(PI())', [angle]],
	EVEN: ['Rounds away from zero to the nearest even integer.', 'Redondea alejándose de cero al entero par más cercano.', 'EVEN(3.2)', [num]],
	EXP: ['e raised to a power.', 'e elevado a una potencia.', 'EXP(1)', [['exponent', 'exponente', 'Power of e.', 'Potencia de e.']]],
	FACT: ['Factorial of a number.', 'Factorial de un número.', 'FACT(5)', [['number', 'número', 'Integer ≥ 0.', 'Entero ≥ 0.']]],
	FACTDOUBLE: ['Double factorial (n·(n-2)·…).', 'Factorial doble (n·(n-2)·…).', 'FACTDOUBLE(7)', [['number', 'número', 'Integer ≥ 0.', 'Entero ≥ 0.']]],
	FLOOR: ['Rounds down to the nearest multiple.', 'Redondea hacia abajo al múltiplo más cercano.', 'FLOOR(4.7,0.5)', [num, ['significance', 'cifra_significativa', 'Multiple to round to.', 'Múltiplo al que se redondea.', '?']]],
	'FLOOR.MATH': [
		'Rounds down to the nearest multiple (mode for negative numbers).',
		'Redondea hacia abajo al múltiplo más cercano (con modo para negativos).',
		'FLOOR.MATH(-4.7,1,1)',
		[num, ['significance', 'cifra_significativa', 'Multiple; 1 by default.', 'Múltiplo; 1 por defecto.', '?'], ['mode', 'modo', 'Non-zero: negatives round toward zero.', 'Distinto de 0: los negativos se acercan a cero.', '?']]
	],
	'FLOOR.PRECISE': ['Rounds down to the nearest multiple, whatever the sign.', 'Redondea hacia abajo al múltiplo más cercano, sea cual sea el signo.', 'FLOOR.PRECISE(4.7,2)', [num, ['significance', 'cifra_significativa', 'Multiple; 1 by default.', 'Múltiplo; 1 por defecto.', '?']]],
	GCD: ['Greatest common divisor.', 'Máximo común divisor.', 'GCD(24,36)', [['number1', 'valor1', 'First integer or range.', 'Primer entero o rango.'], ['number2', 'valor2', 'More integers or ranges.', 'Más enteros o rangos.', '?+']]],
	INT: ['Rounds down to the nearest integer.', 'Redondea hacia abajo al entero más cercano.', 'INT(-3.7)', [num]],
	LCM: ['Least common multiple.', 'Mínimo común múltiplo.', 'LCM(4,6)', [['number1', 'valor1', 'First integer or range.', 'Primer entero o rango.'], ['number2', 'valor2', 'More integers or ranges.', 'Más enteros o rangos.', '?+']]],
	LN: ['Natural logarithm (base e).', 'Logaritmo natural (base e).', 'LN(10)', [['number', 'número', 'Positive number.', 'Número positivo.']]],
	LOG: ['Logarithm in a base (10 by default).', 'Logaritmo en una base (10 por defecto).', 'LOG(8,2)', [['number', 'número', 'Positive number.', 'Número positivo.'], ['base', 'base', 'Base of the logarithm; 10 by default.', 'Base del logaritmo; 10 por defecto.', '?']]],
	LOG10: ['Base-10 logarithm.', 'Logaritmo en base 10.', 'LOG10(1000)', [['number', 'número', 'Positive number.', 'Número positivo.']]],
	MMULT: ['Matrix product of two arrays.', 'Producto matricial de dos matrices.', 'MMULT(A1:B2,D1:E2)', [['array1', 'matriz1', 'First matrix (its columns = rows of the second).', 'Primera matriz (sus columnas = filas de la segunda).'], ['array2', 'matriz2', 'Second matrix.', 'Segunda matriz.']]],
	MOD: ['Remainder of a division (with the divisor’s sign).', 'Resto de una división (con el signo del divisor).', 'MOD(10,3)', [['number', 'dividendo', 'Number to divide.', 'Número que se divide.'], ['divisor', 'divisor', 'Number to divide by.', 'Número por el que se divide.']]],
	MROUND: ['Rounds to the nearest multiple.', 'Redondea al múltiplo más cercano.', 'MROUND(17,5)', [num, ['multiple', 'múltiplo', 'Multiple to round to.', 'Múltiplo al que se redondea.']]],
	MULTINOMIAL: ['Multinomial coefficient of a set of numbers.', 'Coeficiente multinomial de un conjunto de números.', 'MULTINOMIAL(2,3,4)', [['number1', 'valor1', 'First number.', 'Primer número.'], ['number2', 'valor2', 'More numbers.', 'Más números.', '?+']]],
	MUNIT: ['Identity matrix of a size.', 'Matriz identidad de un tamaño.', 'MUNIT(3)', [['dimension', 'dimensión', 'Rows and columns of the matrix.', 'Filas y columnas de la matriz.']]],
	ODD: ['Rounds away from zero to the nearest odd integer.', 'Redondea alejándose de cero al entero impar más cercano.', 'ODD(2.1)', [num]],
	PI: ['The number π (3.14159…).', 'El número π (3,14159…).', 'PI()*2', []],
	POWER: ['A number raised to a power.', 'Un número elevado a una potencia.', 'POWER(2,10)', [['base', 'base', 'Base number.', 'Número base.'], ['exponent', 'exponente', 'Power to raise it to.', 'Potencia a la que se eleva.']]],
	PRODUCT: ['Multiplies numbers and ranges.', 'Multiplica números y rangos.', 'PRODUCT(A1:A3,2)', [['number1', 'valor1', 'First number or range.', 'Primer número o rango.'], ['number2', 'valor2', 'More numbers or ranges.', 'Más números o rangos.', '?+']]],
	QUOTIENT: ['Integer part of a division.', 'Parte entera de una división.', 'QUOTIENT(10,3)', [['numerator', 'dividendo', 'Number to divide.', 'Número que se divide.'], ['denominator', 'divisor', 'Number to divide by.', 'Número por el que se divide.']]],
	RADIANS: ['Converts degrees to radians.', 'Convierte grados en radianes.', 'RADIANS(180)', [['angle', 'ángulo', 'Angle in degrees.', 'Ángulo en grados.']]],
	RAND: ['Random number between 0 and 1 (recalculated on every change).', 'Número aleatorio entre 0 y 1 (se recalcula con cada cambio).', 'RAND()*100', []],
	RANDBETWEEN: ['Random integer between two values.', 'Entero aleatorio entre dos valores.', 'RANDBETWEEN(1,6)', [['bottom', 'inferior', 'Smallest value.', 'Valor más pequeño.'], ['top', 'superior', 'Largest value.', 'Valor más grande.']]],
	ROMAN: ['Converts a number to Roman numerals.', 'Convierte un número en números romanos.', 'ROMAN(2024)', [['number', 'número', 'Integer from 1 to 3999.', 'Entero de 1 a 3999.'], ['form', 'forma', 'Simplification level (0 classic).', 'Nivel de simplificación (0 clásico).', '?']]],
	ROUND: ['Rounds to a number of decimal places.', 'Redondea a un número de decimales.', 'ROUND(3.14159,2)', [num, ['num_digits', 'posiciones', 'Decimal places (negative: tens, hundreds…).', 'Decimales (negativo: decenas, centenas…).', '?']]],
	ROUNDDOWN: ['Rounds toward zero to a number of decimal places.', 'Redondea hacia cero a un número de decimales.', 'ROUNDDOWN(3.789,1)', [num, ['num_digits', 'posiciones', 'Decimal places.', 'Decimales.', '?']]],
	ROUNDUP: ['Rounds away from zero to a number of decimal places.', 'Redondea alejándose de cero a un número de decimales.', 'ROUNDUP(3.211,1)', [num, ['num_digits', 'posiciones', 'Decimal places.', 'Decimales.', '?']]],
	SEC: ['Secant of an angle.', 'Secante de un ángulo.', 'SEC(1)', [angle]],
	SECH: ['Hyperbolic secant.', 'Secante hiperbólica.', 'SECH(1)', [num]],
	SERIESSUM: [
		'Sum of a power series.',
		'Suma de una serie de potencias.',
		'SERIESSUM(2,0,1,A1:A4)',
		[['x', 'x', 'Value of the variable.', 'Valor de la variable.'], ['n', 'n', 'First power.', 'Primera potencia.'], ['m', 'm', 'Step between powers.', 'Paso entre potencias.'], ['coefficients', 'coeficientes', 'Coefficients of each term.', 'Coeficientes de cada término.']]
	],
	SIGN: ['1 if positive, -1 if negative, 0 if zero.', '1 si es positivo, -1 si es negativo, 0 si es cero.', 'SIGN(-12)', [num]],
	SIN: ['Sine of an angle.', 'Seno de un ángulo.', 'SIN(PI()/2)', [angle]],
	SINH: ['Hyperbolic sine.', 'Seno hiperbólico.', 'SINH(1)', [num]],
	SQRT: ['Square root.', 'Raíz cuadrada.', 'SQRT(16)', [['number', 'número', 'Number ≥ 0.', 'Número ≥ 0.']]],
	SQRTPI: ['Square root of the number times π.', 'Raíz cuadrada del número por π.', 'SQRTPI(2)', [['number', 'número', 'Number ≥ 0.', 'Número ≥ 0.']]],
	SUBTOTAL: [
		'Subtotal of ranges (ignores other SUBTOTALs; 101–111 also ignore hidden rows).',
		'Subtotal de rangos (ignora otros SUBTOTALES; 101–111 ignoran además las filas ocultas).',
		'SUBTOTAL(109,B2:B20)',
		[
			['function_code', 'código_función', '1 AVERAGE, 2 COUNT, 3 COUNTA, 4 MAX, 5 MIN, 6 PRODUCT, 7 STDEV, 9 SUM… (+100 ignores hidden rows).', '1 PROMEDIO, 2 CONTAR, 3 CONTARA, 4 MAX, 5 MIN, 6 PRODUCTO, 7 DESVEST, 9 SUMA… (+100 ignora filas ocultas).'],
			['range1', 'rango1', 'Range to summarize.', 'Rango que se resume.'],
			['range2', 'rango2', 'More ranges.', 'Más rangos.', '?+']
		]
	],
	SUM: ['Adds numbers and ranges.', 'Suma números y rangos.', 'SUM(A1:A10,5)', [['number1', 'valor1', 'First number or range to add.', 'Primer número o rango que se suma.'], ['number2', 'valor2', 'More numbers or ranges.', 'Más números o rangos.', '?+']]],
	SUMIF: [
		'Adds the cells that meet a condition.',
		'Suma las celdas que cumplen una condición.',
		'SUMIF(A2:A20,"Food",C2:C20)',
		[
			['range', 'rango', 'Cells checked against the criterion.', 'Celdas que se comparan con el criterio.'],
			['criterion', 'criterio', 'Condition: "Food", ">100", "<>"&E1…', 'Condición: "Comida", ">100", "<>"&E1…'],
			['sum_range', 'rango_suma', 'Cells to add, if not `range`.', 'Celdas que se suman, si no es `rango`.', '?']
		]
	],
	SUMIFS: [
		'Adds the cells that meet several conditions.',
		'Suma las celdas que cumplen varias condiciones.',
		'SUMIFS(C2:C20,A2:A20,"Food",B2:B20,">=2024-01-01")',
		[
			['sum_range', 'rango_suma', 'Cells to add.', 'Celdas que se suman.'],
			['criteria_range1', 'rango_criterios1', 'First range to check.', 'Primer rango que se comprueba.'],
			['criterion1', 'criterio1', 'Condition for that range.', 'Condición para ese rango.'],
			['criteria_range2', 'rango_criterios2', 'More range / condition pairs.', 'Más pares de rango y condición.', '?+'],
			['criterion2', 'criterio2', 'Condition for that range.', 'Condición para ese rango.', '?']
		]
	],
	SUMPRODUCT: ['Multiplies matching items of arrays and adds the products.', 'Multiplica los elementos correspondientes de matrices y suma los productos.', 'SUMPRODUCT(B2:B5,C2:C5)', [['array1', 'matriz1', 'First array.', 'Primera matriz.'], ['array2', 'matriz2', 'More arrays of the same size.', 'Más matrices del mismo tamaño.', '?+']]],
	SUMSQ: ['Sum of the squares.', 'Suma de los cuadrados.', 'SUMSQ(3,4)', [['number1', 'valor1', 'First number or range.', 'Primer número o rango.'], ['number2', 'valor2', 'More numbers or ranges.', 'Más números o rangos.', '?+']]],
	SUMX2MY2: ['Sum of the differences of squares of two arrays.', 'Suma de las diferencias de los cuadrados de dos matrices.', 'SUMX2MY2(A1:A3,B1:B3)', [['array_x', 'matriz_x', 'First array.', 'Primera matriz.'], ['array_y', 'matriz_y', 'Second array.', 'Segunda matriz.']]],
	SUMX2PY2: ['Sum of the sums of squares of two arrays.', 'Suma de las sumas de los cuadrados de dos matrices.', 'SUMX2PY2(A1:A3,B1:B3)', [['array_x', 'matriz_x', 'First array.', 'Primera matriz.'], ['array_y', 'matriz_y', 'Second array.', 'Segunda matriz.']]],
	SUMXMY2: ['Sum of the squares of the differences of two arrays.', 'Suma de los cuadrados de las diferencias de dos matrices.', 'SUMXMY2(A1:A3,B1:B3)', [['array_x', 'matriz_x', 'First array.', 'Primera matriz.'], ['array_y', 'matriz_y', 'Second array.', 'Segunda matriz.']]],
	TAN: ['Tangent of an angle.', 'Tangente de un ángulo.', 'TAN(PI()/4)', [angle]],
	TANH: ['Hyperbolic tangent.', 'Tangente hiperbólica.', 'TANH(1)', [num]],
	TRUNC: ['Cuts the decimals off (toward zero).', 'Corta los decimales (hacia cero).', 'TRUNC(8.97,1)', [num, ['num_digits', 'posiciones', 'Decimals to keep; 0 by default.', 'Decimales que se conservan; 0 por defecto.', '?']]]
};
