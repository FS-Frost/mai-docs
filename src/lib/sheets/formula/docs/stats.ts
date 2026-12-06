// Statistics.
import type { ArgDoc, DocTable } from './types.ts';

const n1: ArgDoc = ['number1', 'valor1', 'First number or range.', 'Primer número o rango.'];
const n2: ArgDoc = ['number2', 'valor2', 'More numbers or ranges.', 'Más números o rangos.', '?+'];
const v1: ArgDoc = ['value1', 'valor1', 'First value or range.', 'Primer valor o rango.'];
const v2: ArgDoc = ['value2', 'valor2', 'More values or ranges.', 'Más valores o rangos.', '?+'];
const x: ArgDoc = ['x', 'x', 'Value at which to evaluate.', 'Valor en el que se evalúa.'];
const mean: ArgDoc = ['mean', 'media', 'Mean of the distribution.', 'Media de la distribución.'];
const sd: ArgDoc = ['standard_dev', 'desv_estándar', 'Standard deviation (> 0).', 'Desviación estándar (> 0).'];
const cum: ArgDoc = ['cumulative', 'acumulado', 'TRUE: cumulative distribution; FALSE: density/probability.', 'VERDADERO: distribución acumulada; FALSO: densidad o probabilidad.'];
const prob: ArgDoc = ['probability', 'probabilidad', 'Probability, between 0 and 1.', 'Probabilidad, entre 0 y 1.'];
const df: ArgDoc = ['degrees_freedom', 'grados_libertad', 'Degrees of freedom.', 'Grados de libertad.'];
const df1: ArgDoc = ['degrees_freedom1', 'grados_libertad1', 'Numerator degrees of freedom.', 'Grados de libertad del numerador.'];
const df2: ArgDoc = ['degrees_freedom2', 'grados_libertad2', 'Denominator degrees of freedom.', 'Grados de libertad del denominador.'];
const ys: ArgDoc = ['known_y', 'datos_y', 'Dependent values (y).', 'Valores dependientes (y).'];
const xs: ArgDoc = ['known_x', 'datos_x', 'Independent values (x).', 'Valores independientes (x).'];
const data: ArgDoc = ['data', 'datos', 'Range or array of numbers.', 'Rango o matriz de números.'];
const alpha: ArgDoc = ['alpha', 'alfa', 'Shape parameter α.', 'Parámetro de forma α.'];
const beta: ArgDoc = ['beta', 'beta', 'Shape/scale parameter β.', 'Parámetro de forma o escala β.'];
const arr1: ArgDoc = ['array1', 'matriz1', 'First set of values.', 'Primer conjunto de valores.'];
const arr2: ArgDoc = ['array2', 'matriz2', 'Second set of values (same size).', 'Segundo conjunto de valores (mismo tamaño).'];
const range: ArgDoc = ['range', 'rango', 'Cells checked against the criterion.', 'Celdas que se comparan con el criterio.'];
const crit: ArgDoc = ['criterion', 'criterio', 'Condition: 5, ">100", "Yes", "<>"&E1…', 'Condición: 5, ">100", "Sí", "<>"&E1…'];
const k: ArgDoc = ['k', 'k', 'Position from the top (1 = largest).', 'Posición desde arriba (1 = el mayor).'];
const opt = (a: ArgDoc): ArgDoc => [a[0], a[1], a[2], a[3], '?'];
const ifs = (target: [string, string, string, string]): ArgDoc[] => [
	[...target],
	['criteria_range1', 'rango_criterios1', 'First range to check.', 'Primer rango que se comprueba.'],
	['criterion1', 'criterio1', 'Condition for that range.', 'Condición para ese rango.'],
	['criteria_range2', 'rango_criterios2', 'More range / condition pairs.', 'Más pares de rango y condición.', '?+'],
	['criterion2', 'criterio2', 'Condition for that range.', 'Condición para ese rango.', '?']
];

export const STATS: DocTable = {
	AVEDEV: ['Average of absolute deviations from the mean.', 'Promedio de las desviaciones absolutas respecto de la media.', 'AVEDEV(A1:A10)', [n1, n2]],
	AVERAGE: ['Arithmetic mean of numbers (text and blanks ignored).', 'Media aritmética de números (se ignoran textos y vacíos).', 'AVERAGE(B2:B20)', [n1, n2]],
	AVERAGEA: ['Mean counting text as 0 and TRUE as 1.', 'Media contando el texto como 0 y VERDADERO como 1.', 'AVERAGEA(A1:A10)', [v1, v2]],
	AVERAGEIF: ['Average of the cells that meet a condition.', 'Promedio de las celdas que cumplen una condición.', 'AVERAGEIF(A2:A20,"North",C2:C20)', [range, crit, ['average_range', 'rango_promedio', 'Cells to average, if not `range`.', 'Celdas que se promedian, si no es `rango`.', '?']]],
	AVERAGEIFS: ['Average of the cells that meet several conditions.', 'Promedio de las celdas que cumplen varias condiciones.', 'AVERAGEIFS(C2:C20,A2:A20,"North",B2:B20,">10")', ifs(['average_range', 'rango_promedio', 'Cells to average.', 'Celdas que se promedian.'])],
	'BETA.DIST': [
		'Beta distribution.',
		'Distribución beta.',
		'BETA.DIST(0.4,4,5,TRUE)',
		[x, alpha, beta, cum, ['A', 'A', 'Lower bound; 0 by default.', 'Límite inferior; 0 por defecto.', '?'], ['B', 'B', 'Upper bound; 1 by default.', 'Límite superior; 1 por defecto.', '?']]
	],
	'BETA.INV': ['Inverse of the cumulative beta distribution.', 'Inversa de la distribución beta acumulada.', 'BETA.INV(0.6,4,5)', [prob, alpha, beta, ['A', 'A', 'Lower bound; 0 by default.', 'Límite inferior; 0 por defecto.', '?'], ['B', 'B', 'Upper bound; 1 by default.', 'Límite superior; 1 por defecto.', '?']]],
	'BINOM.DIST': [
		'Binomial distribution: probability of k successes in n trials.',
		'Distribución binomial: probabilidad de k éxitos en n intentos.',
		'BINOM.DIST(6,10,0.5,FALSE)',
		[['number_s', 'núm_éxitos', 'Number of successes.', 'Número de éxitos.'], ['trials', 'ensayos', 'Number of trials.', 'Número de intentos.'], ['probability_s', 'prob_éxito', 'Probability of success in each trial.', 'Probabilidad de éxito en cada intento.'], cum]
	],
	CHIDIST: ['Chi-squared distribution (left tail).', 'Distribución chi cuadrado (cola izquierda).', 'CHIDIST(0.5,1,TRUE)', [x, df, cum]],
	CHIDISTRT: ['Right-tailed chi-squared probability.', 'Probabilidad chi cuadrado de cola derecha.', 'CHIDISTRT(18.3,10)', [x, df]],
	CHIINV: ['Inverse of the left-tailed chi-squared distribution.', 'Inversa de la distribución chi cuadrado de cola izquierda.', 'CHIINV(0.93,1)', [prob, df]],
	CHIINVRT: ['Inverse of the right-tailed chi-squared distribution.', 'Inversa de la distribución chi cuadrado de cola derecha.', 'CHIINVRT(0.05,10)', [prob, df]],
	CHITEST: ['Chi-squared test of independence: the p-value.', 'Prueba chi cuadrado de independencia: el valor p.', 'CHITEST(A2:B4,D2:E4)', [['actual_range', 'rango_observado', 'Observed values.', 'Valores observados.'], ['expected_range', 'rango_esperado', 'Expected values.', 'Valores esperados.']]],
	CORREL: ['Correlation coefficient of two sets of values.', 'Coeficiente de correlación de dos conjuntos de valores.', 'CORREL(A2:A20,B2:B20)', [arr1, arr2]],
	COUNT: ['Counts the cells that contain numbers.', 'Cuenta las celdas que contienen números.', 'COUNT(A1:A20)', [v1, v2]],
	COUNTA: ['Counts the cells that are not empty.', 'Cuenta las celdas que no están vacías.', 'COUNTA(A1:A20)', [v1, v2]],
	COUNTBLANK: ['Counts the empty cells of a range.', 'Cuenta las celdas vacías de un rango.', 'COUNTBLANK(A1:A20)', [['range', 'rango', 'Range to check.', 'Rango que se comprueba.']]],
	COUNTIF: ['Counts the cells that meet a condition.', 'Cuenta las celdas que cumplen una condición.', 'COUNTIF(A2:A20,">=50")', [range, crit]],
	COUNTIFS: [
		'Counts the rows that meet several conditions.',
		'Cuenta las filas que cumplen varias condiciones.',
		'COUNTIFS(A2:A20,"North",B2:B20,">10")',
		[
			['criteria_range1', 'rango_criterios1', 'First range to check.', 'Primer rango que se comprueba.'],
			['criterion1', 'criterio1', 'Condition for that range.', 'Condición para ese rango.'],
			['criteria_range2', 'rango_criterios2', 'More range / condition pairs.', 'Más pares de rango y condición.', '?+'],
			['criterion2', 'criterio2', 'Condition for that range.', 'Condición para ese rango.', '?']
		]
	],
	COVAR: ['Population covariance (same as COVARIANCE.P).', 'Covarianza de la población (igual que COVARIANCE.P).', 'COVAR(A2:A10,B2:B10)', [arr1, arr2]],
	'COVARIANCE.P': ['Population covariance of two sets of values.', 'Covarianza de la población de dos conjuntos de valores.', 'COVARIANCE.P(A2:A10,B2:B10)', [arr1, arr2]],
	'COVARIANCE.S': ['Sample covariance of two sets of values.', 'Covarianza de la muestra de dos conjuntos de valores.', 'COVARIANCE.S(A2:A10,B2:B10)', [arr1, arr2]],
	CRITBINOM: [
		'Smallest k whose cumulative binomial probability is ≥ alpha.',
		'Menor k cuya probabilidad binomial acumulada es ≥ alfa.',
		'CRITBINOM(10,0.5,0.75)',
		[['trials', 'ensayos', 'Number of trials.', 'Número de intentos.'], ['probability_s', 'prob_éxito', 'Probability of success.', 'Probabilidad de éxito.'], ['alpha', 'alfa', 'Criterion value, between 0 and 1.', 'Valor del criterio, entre 0 y 1.']]
	],
	DEVSQ: ['Sum of squared deviations from the mean.', 'Suma de los cuadrados de las desviaciones respecto de la media.', 'DEVSQ(A1:A10)', [n1, n2]],
	'EXPON.DIST': ['Exponential distribution.', 'Distribución exponencial.', 'EXPON.DIST(0.2,10,TRUE)', [x, ['lambda', 'lambda', 'Rate parameter (> 0).', 'Parámetro de tasa (> 0).'], cum]],
	'F.DIST': ['F distribution (left tail).', 'Distribución F (cola izquierda).', 'F.DIST(15.2,6,4,TRUE)', [x, df1, df2, cum]],
	'F.DIST.RT': ['Right-tailed F probability.', 'Probabilidad F de cola derecha.', 'F.DIST.RT(15.2,6,4)', [x, df1, df2]],
	'F.INV': ['Inverse of the left-tailed F distribution.', 'Inversa de la distribución F de cola izquierda.', 'F.INV(0.01,6,4)', [prob, df1, df2]],
	'F.INV.RT': ['Inverse of the right-tailed F distribution.', 'Inversa de la distribución F de cola derecha.', 'F.INV.RT(0.01,6,4)', [prob, df1, df2]],
	'F.TEST': ['F-test: probability that two variances are not significantly different.', 'Prueba F: probabilidad de que dos varianzas no difieran significativamente.', 'F.TEST(A2:A10,B2:B10)', [arr1, arr2]],
	FISHER: ['Fisher transformation.', 'Transformación de Fisher.', 'FISHER(0.75)', [['x', 'x', 'Value between -1 and 1.', 'Valor entre -1 y 1.']]],
	FISHERINV: ['Inverse of the Fisher transformation.', 'Inversa de la transformación de Fisher.', 'FISHERINV(0.97)', [['y', 'y', 'Value to transform back.', 'Valor que se transforma de vuelta.']]],
	FORECAST: ['Predicts a y value on the linear trend of known data.', 'Predice un valor y sobre la tendencia lineal de los datos conocidos.', 'FORECAST(30,B2:B10,A2:A10)', [['x', 'x', 'x for which to predict y.', 'x para el que se predice y.'], ys, xs]],
	FREQUENCY: ['How many values fall in each interval (returns a column).', 'Cuántos valores caen en cada intervalo (devuelve una columna).', 'FREQUENCY(A2:A50,C2:C5)', [data, ['bins', 'intervalos', 'Upper limits of the intervals.', 'Límites superiores de los intervalos.']]],
	GAMMA: ['Gamma function.', 'Función gamma.', 'GAMMA(5)', [['number', 'número', 'Number (not 0 or a negative integer).', 'Número (no 0 ni un entero negativo).']]],
	'GAMMA.DIST': ['Gamma distribution.', 'Distribución gamma.', 'GAMMA.DIST(10,9,2,FALSE)', [x, alpha, beta, cum]],
	'GAMMA.INV': ['Inverse of the cumulative gamma distribution.', 'Inversa de la distribución gamma acumulada.', 'GAMMA.INV(0.07,9,2)', [prob, alpha, beta]],
	GAMMALN: ['Natural logarithm of the gamma function.', 'Logaritmo natural de la función gamma.', 'GAMMALN(4.5)', [['x', 'x', 'Positive number.', 'Número positivo.']]],
	'GAMMALN.PRECISE': ['Natural logarithm of the gamma function.', 'Logaritmo natural de la función gamma.', 'GAMMALN.PRECISE(4.5)', [['x', 'x', 'Positive number.', 'Número positivo.']]],
	GAUSS: ['Probability that a standard normal value is between the mean and z.', 'Probabilidad de que un valor normal estándar esté entre la media y z.', 'GAUSS(2)', [['z', 'z', 'Number of standard deviations.', 'Número de desviaciones estándar.']]],
	GEOMEAN: ['Geometric mean of positive numbers.', 'Media geométrica de números positivos.', 'GEOMEAN(A1:A5)', [n1, n2]],
	GROWTH: ['Values on the exponential trend of known data.', 'Valores sobre la tendencia exponencial de los datos conocidos.', 'GROWTH(B2:B7,A2:A7,A8:A9)', [ys, opt(xs), ['new_x', 'nuevos_x', 'x values for which to return y.', 'Valores x para los que se devuelve y.', '?'], ['const', 'constante', 'FALSE forces b = 1.', 'FALSO fuerza b = 1.', '?']]],
	HARMEAN: ['Harmonic mean of positive numbers.', 'Media armónica de números positivos.', 'HARMEAN(A1:A5)', [n1, n2]],
	'HYPGEOM.DIST': [
		'Hypergeometric distribution (sampling without replacement).',
		'Distribución hipergeométrica (muestreo sin reposición).',
		'HYPGEOM.DIST(1,4,8,20,TRUE)',
		[['sample_s', 'éxitos_muestra', 'Successes in the sample.', 'Éxitos en la muestra.'], ['number_sample', 'tamaño_muestra', 'Size of the sample.', 'Tamaño de la muestra.'], ['population_s', 'éxitos_población', 'Successes in the population.', 'Éxitos en la población.'], ['number_pop', 'tamaño_población', 'Size of the population.', 'Tamaño de la población.'], cum]
	],
	INTERCEPT: ['Where the linear regression line crosses the y axis.', 'Dónde corta la recta de regresión lineal el eje y.', 'INTERCEPT(B2:B10,A2:A10)', [ys, xs]],
	KURT: ['Kurtosis of a data set.', 'Curtosis de un conjunto de datos.', 'KURT(A1:A20)', [n1, n2]],
	LARGE: ['The k-th largest value.', 'El k-ésimo valor más grande.', 'LARGE(B2:B20,2)', [data, k]],
	LINEST: ['Linear regression statistics (slope and intercept…) as an array.', 'Estadísticas de regresión lineal (pendiente, ordenada…) como matriz.', 'LINEST(B2:B10,A2:A10)', [ys, opt(xs), ['const', 'constante', 'FALSE forces the intercept to 0.', 'FALSO fuerza la ordenada a 0.', '?'], ['stats', 'estadística', 'TRUE returns extra statistics.', 'VERDADERO devuelve estadísticas adicionales.', '?']]],
	LOGEST: ['Exponential regression statistics as an array.', 'Estadísticas de regresión exponencial como matriz.', 'LOGEST(B2:B10,A2:A10)', [ys, opt(xs), ['const', 'constante', 'FALSE forces b = 1.', 'FALSO fuerza b = 1.', '?'], ['stats', 'estadística', 'TRUE returns extra statistics.', 'VERDADERO devuelve estadísticas adicionales.', '?']]],
	LOGINV: ['Inverse of the lognormal cumulative distribution.', 'Inversa de la distribución lognormal acumulada.', 'LOGINV(0.04,3.5,1.2)', [prob, mean, sd]],
	'LOGNORM.DIST': ['Lognormal distribution.', 'Distribución lognormal.', 'LOGNORM.DIST(4,3.5,1.2,TRUE)', [x, mean, sd, cum]],
	'LOGNORM.INV': ['Inverse of the lognormal cumulative distribution.', 'Inversa de la distribución lognormal acumulada.', 'LOGNORM.INV(0.04,3.5,1.2)', [prob, mean, sd]],
	MAX: ['Largest number.', 'El número más grande.', 'MAX(B2:B20)', [n1, n2]],
	MAXA: ['Largest value, counting text as 0 and TRUE as 1.', 'El valor más grande, contando el texto como 0 y VERDADERO como 1.', 'MAXA(A1:A10)', [v1, v2]],
	MAXIFS: ['Largest value among the cells that meet conditions.', 'El valor más grande de las celdas que cumplen condiciones.', 'MAXIFS(C2:C20,A2:A20,"North")', ifs(['max_range', 'rango_max', 'Cells to take the maximum of.', 'Celdas de las que se toma el máximo.'])],
	MEDIAN: ['Middle value of the numbers.', 'El valor central de los números.', 'MEDIAN(B2:B20)', [n1, n2]],
	MIN: ['Smallest number.', 'El número más pequeño.', 'MIN(B2:B20)', [n1, n2]],
	MINA: ['Smallest value, counting text as 0 and TRUE as 1.', 'El valor más pequeño, contando el texto como 0 y VERDADERO como 1.', 'MINA(A1:A10)', [v1, v2]],
	MINIFS: ['Smallest value among the cells that meet conditions.', 'El valor más pequeño de las celdas que cumplen condiciones.', 'MINIFS(C2:C20,A2:A20,"North")', ifs(['min_range', 'rango_min', 'Cells to take the minimum of.', 'Celdas de las que se toma el mínimo.'])],
	'MODE.MULT': ['Most frequent values, as a column.', 'Los valores más frecuentes, como columna.', 'MODE.MULT(A1:A20)', [n1, n2]],
	'MODE.SNGL': ['Most frequent value.', 'El valor más frecuente.', 'MODE.SNGL(A1:A20)', [n1, n2]],
	'NEGBINOM.DIST': [
		'Negative binomial distribution: failures before the s-th success.',
		'Distribución binomial negativa: fracasos antes del s-ésimo éxito.',
		'NEGBINOM.DIST(10,5,0.25,FALSE)',
		[['number_f', 'núm_fracasos', 'Number of failures.', 'Número de fracasos.'], ['number_s', 'núm_éxitos', 'Number of successes.', 'Número de éxitos.'], ['probability_s', 'prob_éxito', 'Probability of success.', 'Probabilidad de éxito.'], cum]
	],
	'NORM.DIST': ['Normal distribution.', 'Distribución normal.', 'NORM.DIST(42,40,1.5,TRUE)', [x, mean, sd, cum]],
	'NORM.INV': ['Inverse of the normal cumulative distribution.', 'Inversa de la distribución normal acumulada.', 'NORM.INV(0.9,40,1.5)', [prob, mean, sd]],
	'NORM.S.DIST': ['Standard normal distribution (mean 0, deviation 1).', 'Distribución normal estándar (media 0, desviación 1).', 'NORM.S.DIST(1.33,TRUE)', [['z', 'z', 'Value at which to evaluate.', 'Valor en el que se evalúa.'], cum]],
	'NORM.S.INV': ['Inverse of the standard normal cumulative distribution.', 'Inversa de la distribución normal estándar acumulada.', 'NORM.S.INV(0.95)', [prob]],
	PEARSON: ['Pearson correlation coefficient.', 'Coeficiente de correlación de Pearson.', 'PEARSON(A2:A20,B2:B20)', [arr1, arr2]],
	'PERCENTILE.EXC': ['k-th percentile, k strictly between 0 and 1.', 'Percentil k, con k estrictamente entre 0 y 1.', 'PERCENTILE.EXC(A1:A20,0.25)', [data, ['k', 'k', 'Percentile, between 0 and 1 (exclusive).', 'Percentil, entre 0 y 1 (exclusivo).']]],
	'PERCENTILE.INC': ['k-th percentile, k from 0 to 1.', 'Percentil k, con k de 0 a 1.', 'PERCENTILE.INC(A1:A20,0.9)', [data, ['k', 'k', 'Percentile, from 0 to 1.', 'Percentil, de 0 a 1.']]],
	'PERCENTRANK.EXC': ['Rank of a value as a percentage (exclusive).', 'Posición de un valor como porcentaje (exclusiva).', 'PERCENTRANK.EXC(A1:A20,8)', [data, x, ['significance', 'cifra_significativa', 'Digits of the result; 3 by default.', 'Dígitos del resultado; 3 por defecto.', '?']]],
	'PERCENTRANK.INC': ['Rank of a value as a percentage (inclusive).', 'Posición de un valor como porcentaje (inclusiva).', 'PERCENTRANK.INC(A1:A20,8)', [data, x, ['significance', 'cifra_significativa', 'Digits of the result; 3 by default.', 'Dígitos del resultado; 3 por defecto.', '?']]],
	PERMUT: ['Number of permutations of k items out of n.', 'Número de permutaciones de k elementos entre n.', 'PERMUT(10,3)', [['n', 'n', 'Number of items.', 'Número de elementos.'], ['k', 'k', 'Items in each permutation.', 'Elementos en cada permutación.']]],
	PERMUTATIONA: ['Permutations with repetition.', 'Permutaciones con repetición.', 'PERMUTATIONA(3,2)', [['n', 'n', 'Number of items.', 'Número de elementos.'], ['k', 'k', 'Items in each permutation.', 'Elementos en cada permutación.']]],
	PHI: ['Density of the standard normal distribution.', 'Densidad de la distribución normal estándar.', 'PHI(0.75)', [['x', 'x', 'Value.', 'Valor.']]],
	'POISSON.DIST': ['Poisson distribution.', 'Distribución de Poisson.', 'POISSON.DIST(2,5,TRUE)', [['x', 'x', 'Number of events.', 'Número de eventos.'], mean, cum]],
	PROB: [
		'Probability that values fall between limits.',
		'Probabilidad de que los valores estén entre unos límites.',
		'PROB(A2:A5,B2:B5,1,3)',
		[['x_range', 'rango_x', 'Values.', 'Valores.'], ['prob_range', 'rango_prob', 'Probability of each value.', 'Probabilidad de cada valor.'], ['lower_limit', 'límite_inf', 'Lower limit.', 'Límite inferior.'], ['upper_limit', 'límite_sup', 'Upper limit; the lower one by default.', 'Límite superior; por defecto el inferior.', '?']]
	],
	'QUARTILE.EXC': ['Quartile of a data set (exclusive).', 'Cuartil de un conjunto de datos (exclusivo).', 'QUARTILE.EXC(A1:A20,1)', [data, ['quart', 'cuartil', '1, 2 or 3.', '1, 2 o 3.']]],
	'QUARTILE.INC': ['Quartile of a data set (inclusive).', 'Cuartil de un conjunto de datos (inclusivo).', 'QUARTILE.INC(A1:A20,3)', [data, ['quart', 'cuartil', '0 min, 1, 2 median, 3, 4 max.', '0 mín, 1, 2 mediana, 3, 4 máx.']]],
	'RANK.AVG': ['Rank of a number in a list; ties get the average rank.', 'Posición de un número en una lista; los empates reciben la posición media.', 'RANK.AVG(B2,B$2:B$20)', [['number', 'número', 'Number to rank.', 'Número cuya posición se busca.'], ['ref', 'ref', 'List of numbers.', 'Lista de números.'], ['order', 'orden', '0 descending (default), 1 ascending.', '0 descendente (por defecto), 1 ascendente.', '?']]],
	'RANK.EQ': ['Rank of a number in a list; ties get the top rank.', 'Posición de un número en una lista; los empates reciben la mejor posición.', 'RANK.EQ(B2,B$2:B$20)', [['number', 'número', 'Number to rank.', 'Número cuya posición se busca.'], ['ref', 'ref', 'List of numbers.', 'Lista de números.'], ['order', 'orden', '0 descending (default), 1 ascending.', '0 descendente (por defecto), 1 ascendente.', '?']]],
	RSQ: ['Square of the correlation coefficient (R²).', 'Cuadrado del coeficiente de correlación (R²).', 'RSQ(B2:B10,A2:A10)', [ys, xs]],
	SKEW: ['Skewness of a sample.', 'Asimetría de una muestra.', 'SKEW(A1:A20)', [n1, n2]],
	'SKEW.P': ['Skewness of a population.', 'Asimetría de una población.', 'SKEW.P(A1:A20)', [n1, n2]],
	SLOPE: ['Slope of the linear regression line.', 'Pendiente de la recta de regresión lineal.', 'SLOPE(B2:B10,A2:A10)', [ys, xs]],
	SMALL: ['The k-th smallest value.', 'El k-ésimo valor más pequeño.', 'SMALL(B2:B20,2)', [data, ['k', 'k', 'Position from the bottom (1 = smallest).', 'Posición desde abajo (1 = el menor).']]],
	STANDARDIZE: ['Normalized value (z-score).', 'Valor normalizado (puntuación z).', 'STANDARDIZE(42,40,1.5)', [['x', 'x', 'Value to normalize.', 'Valor que se normaliza.'], mean, sd]],
	STDEVA: ['Sample standard deviation, counting text as 0 and TRUE as 1.', 'Desviación estándar de la muestra, contando el texto como 0 y VERDADERO como 1.', 'STDEVA(A1:A10)', [v1, v2]],
	'STDEV.P': ['Standard deviation of a population.', 'Desviación estándar de una población.', 'STDEV.P(A1:A20)', [n1, n2]],
	STDEVPA: ['Population standard deviation, counting text as 0 and TRUE as 1.', 'Desviación estándar de la población, contando el texto como 0 y VERDADERO como 1.', 'STDEVPA(A1:A10)', [v1, v2]],
	'STDEV.S': ['Standard deviation of a sample.', 'Desviación estándar de una muestra.', 'STDEV.S(A1:A20)', [n1, n2]],
	STEYX: ['Standard error of the predicted y in a linear regression.', 'Error estándar de la y prevista en una regresión lineal.', 'STEYX(B2:B10,A2:A10)', [ys, xs]],
	'T.DIST': ['Student’s t distribution (left tail).', 'Distribución t de Student (cola izquierda).', 'T.DIST(1.96,60,TRUE)', [x, df, cum]],
	'T.DIST.RT': ['Right-tailed Student’s t probability.', 'Probabilidad t de Student de cola derecha.', 'T.DIST.RT(1.96,60)', [x, df]],
	'T.INV': ['Inverse of the left-tailed Student’s t distribution.', 'Inversa de la distribución t de Student de cola izquierda.', 'T.INV(0.75,2)', [prob, df]],
	'T.TEST': [
		'Student’s t-test: p-value for two samples.',
		'Prueba t de Student: valor p de dos muestras.',
		'T.TEST(A2:A10,B2:B10,2,1)',
		[arr1, arr2, ['tails', 'colas', '1 one-tailed, 2 two-tailed.', '1 una cola, 2 dos colas.'], ['type', 'tipo', '1 paired, 2 equal variance, 3 unequal variance.', '1 pareada, 2 varianzas iguales, 3 varianzas distintas.']]
	],
	TREND: ['Values on the linear trend of known data.', 'Valores sobre la tendencia lineal de los datos conocidos.', 'TREND(B2:B7,A2:A7,A8:A9)', [ys, opt(xs), ['new_x', 'nuevos_x', 'x values for which to return y.', 'Valores x para los que se devuelve y.', '?'], ['const', 'constante', 'FALSE forces the intercept to 0.', 'FALSO fuerza la ordenada a 0.', '?']]],
	TRIMMEAN: ['Mean excluding a share of the extreme values.', 'Media excluyendo una parte de los valores extremos.', 'TRIMMEAN(A1:A20,0.2)', [data, ['percent', 'porcentaje', 'Share of values to exclude, between 0 and 1.', 'Parte de los valores que se excluye, entre 0 y 1.']]],
	VARA: ['Sample variance, counting text as 0 and TRUE as 1.', 'Varianza de la muestra, contando el texto como 0 y VERDADERO como 1.', 'VARA(A1:A10)', [v1, v2]],
	'VAR.P': ['Variance of a population.', 'Varianza de una población.', 'VAR.P(A1:A20)', [n1, n2]],
	VARPA: ['Population variance, counting text as 0 and TRUE as 1.', 'Varianza de la población, contando el texto como 0 y VERDADERO como 1.', 'VARPA(A1:A10)', [v1, v2]],
	'VAR.S': ['Variance of a sample.', 'Varianza de una muestra.', 'VAR.S(A1:A20)', [n1, n2]],
	'WEIBULL.DIST': ['Weibull distribution.', 'Distribución de Weibull.', 'WEIBULL.DIST(105,20,100,TRUE)', [x, alpha, beta, cum]],
	'Z.TEST': [
		'One-tailed p-value of a z-test.',
		'Valor p de una cola de una prueba z.',
		'Z.TEST(A1:A10,4)',
		[data, ['x', 'x', 'Value to test.', 'Valor que se prueba.'], ['sigma', 'sigma', 'Population standard deviation; the sample’s by default.', 'Desviación estándar de la población; por defecto la de la muestra.', '?']]
	]
};
