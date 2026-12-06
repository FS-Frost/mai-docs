// Dates and times, finance, database.
import type { ArgDoc, DocTable } from './types.ts';

const serial: ArgDoc = ['date', 'fecha', 'Date (or date-time) to read.', 'Fecha (o fecha y hora) que se lee.'];
const timeArg: ArgDoc = ['time', 'hora', 'Time (or date-time) to read.', 'Hora (o fecha y hora) que se lee.'];
const start: ArgDoc = ['start_date', 'fecha_inicial', 'First date.', 'Fecha inicial.'];
const end: ArgDoc = ['end_date', 'fecha_final', 'Last date.', 'Fecha final.'];
const holidays: ArgDoc = ['holidays', 'festivos', 'Range of dates that are not working days.', 'Rango de fechas que no son laborables.', '?'];
const weekend: ArgDoc = ['weekend', 'fin_de_semana', '1 Sat–Sun (default), 2 Sun–Mon… 11 Sun only… or text "0000011".', '1 sáb–dom (por defecto), 2 dom–lun… 11 solo dom… o texto "0000011".', '?'];
const rate: ArgDoc = ['rate', 'tasa', 'Interest rate per period (e.g. 5%/12 monthly).', 'Tasa de interés por período (p. ej. 5%/12 mensual).'];
const nper: ArgDoc = ['number_of_periods', 'núm_períodos', 'Total number of payments.', 'Número total de pagos.'];
const pmt: ArgDoc = ['payment', 'pago', 'Payment each period (negative = money paid).', 'Pago de cada período (negativo = dinero que se paga).'];
const pv: ArgDoc = ['present_value', 'valor_actual', 'Value today (the loan amount).', 'Valor actual (el monto del préstamo).'];
const fvOpt: ArgDoc = ['future_value', 'valor_futuro', 'Value left after the last payment; 0 by default.', 'Valor que queda tras el último pago; 0 por defecto.', '?'];
const typeOpt: ArgDoc = ['end_or_beginning', 'tipo', '0 payments at the end of each period (default), 1 at the beginning.', '0 pagos al final de cada período (por defecto), 1 al principio.', '?'];
const per: ArgDoc = ['period', 'período', 'Period to calculate (1 = first).', 'Período que se calcula (1 = el primero).'];
const settlement: ArgDoc = ['settlement', 'liquidación', 'Settlement date of the security.', 'Fecha de liquidación del valor.'];
const maturity: ArgDoc = ['maturity', 'vencimiento', 'Maturity date.', 'Fecha de vencimiento.'];
const basis: ArgDoc = ['day_count', 'base', 'Day count: 0 US 30/360 (default), 1 actual/actual, 2 actual/360, 3 actual/365, 4 European 30/360.', 'Base de días: 0 EE. UU. 30/360 (por defecto), 1 real/real, 2 real/360, 3 real/365, 4 europea 30/360.', '?'];
const cost: ArgDoc = ['cost', 'costo', 'Initial cost of the asset.', 'Costo inicial del bien.'];
const salvage: ArgDoc = ['salvage', 'valor_residual', 'Value at the end of its life.', 'Valor al final de su vida útil.'];
const life: ArgDoc = ['life', 'vida', 'Number of periods of useful life.', 'Número de períodos de vida útil.'];
const db: ArgDoc = ['database', 'base_de_datos', 'Range with headers in its first row.', 'Rango con encabezados en la primera fila.'];
const field: ArgDoc = ['field', 'campo', 'Column: its header in quotes or its number.', 'Columna: su encabezado entre comillas o su número.'];
const criteria: ArgDoc = ['criteria', 'criterios', 'Range with headers and the conditions under them.', 'Rango con encabezados y las condiciones debajo.'];
const dfn = (en: string, es: string, fn: string): DocTable[string] => [en, es, `${fn}(A1:D20,"Sales",F1:F2)`, [db, field, criteria]];

export const DATE_FINANCE: DocTable = {
	// ---------- Dates and times ----------
	DATE: ['Builds a date from year, month and day.', 'Crea una fecha a partir de año, mes y día.', 'DATE(2024,12,31)', [['year', 'año', 'Year (4 digits).', 'Año (4 cifras).'], ['month', 'mes', 'Month (1–12; overflows roll into the year).', 'Mes (1–12; los excesos pasan al año).'], ['day', 'día', 'Day of the month.', 'Día del mes.']]],
	DATEDIF: [
		'Difference between two dates in years, months or days.',
		'Diferencia entre dos fechas en años, meses o días.',
		'DATEDIF(A2,TODAY(),"Y")',
		[start, end, ['unit', 'unidad', '"Y" years, "M" months, "D" days, "MD", "YM", "YD" partial.', '"Y" años, "M" meses, "D" días, "MD", "YM", "YD" parciales.']]
	],
	DATEVALUE: ['Converts a date in text to a date.', 'Convierte una fecha en texto en una fecha.', 'DATEVALUE("2024-12-31")', [['date_text', 'texto_fecha', 'Text with a date.', 'Texto con una fecha.']]],
	DAY: ['Day of the month of a date (1–31).', 'Día del mes de una fecha (1–31).', 'DAY(A2)', [serial]],
	DAYS: ['Days between two dates.', 'Días entre dos fechas.', 'DAYS(B2,A2)', [end, start]],
	DAYS360: ['Days between two dates on a 360-day year.', 'Días entre dos fechas con un año de 360 días.', 'DAYS360(A2,B2)', [start, end, ['method', 'método', 'FALSE US method (default), TRUE European.', 'FALSO método de EE. UU. (por defecto), VERDADERO europeo.', '?']]],
	EDATE: ['Date a number of months before or after another.', 'Fecha varios meses antes o después de otra.', 'EDATE(A2,3)', [start, ['months', 'meses', 'Months to add (negative to go back).', 'Meses que se suman (negativo para retroceder).']]],
	EOMONTH: ['Last day of the month, months before or after a date.', 'Último día del mes, varios meses antes o después de una fecha.', 'EOMONTH(A2,0)', [start, ['months', 'meses', 'Months to move (0 = same month).', 'Meses que se avanza (0 = mismo mes).']]],
	HOUR: ['Hour of a time (0–23).', 'Hora de una hora (0–23).', 'HOUR(A2)', [timeArg]],
	ISOWEEKNUM: ['ISO week number of a date.', 'Número de semana ISO de una fecha.', 'ISOWEEKNUM(A2)', [serial]],
	MINUTE: ['Minutes of a time (0–59).', 'Minutos de una hora (0–59).', 'MINUTE(A2)', [timeArg]],
	MONTH: ['Month of a date (1–12).', 'Mes de una fecha (1–12).', 'MONTH(A2)', [serial]],
	NETWORKDAYS: ['Working days between two dates (Monday to Friday).', 'Días laborables entre dos fechas (de lunes a viernes).', 'NETWORKDAYS(A2,B2,F2:F10)', [start, end, holidays]],
	'NETWORKDAYS.INTL': ['Working days between two dates with a custom weekend.', 'Días laborables entre dos fechas con un fin de semana a medida.', 'NETWORKDAYS.INTL(A2,B2,11)', [start, end, weekend, holidays]],
	NOW: ['Current date and time (recalculated on every change).', 'Fecha y hora actuales (se recalcula con cada cambio).', 'NOW()', []],
	SECOND: ['Seconds of a time (0–59).', 'Segundos de una hora (0–59).', 'SECOND(A2)', [timeArg]],
	TIME: ['Builds a time from hours, minutes and seconds.', 'Crea una hora a partir de horas, minutos y segundos.', 'TIME(14,30,0)', [['hour', 'hora', 'Hours (0–23).', 'Horas (0–23).'], ['minute', 'minuto', 'Minutes.', 'Minutos.'], ['second', 'segundo', 'Seconds.', 'Segundos.']]],
	TIMEVALUE: ['Converts a time in text to a time.', 'Convierte una hora en texto en una hora.', 'TIMEVALUE("14:30")', [['time_text', 'texto_hora', 'Text with a time.', 'Texto con una hora.']]],
	TODAY: ['Today’s date (recalculated every day).', 'La fecha de hoy (se recalcula cada día).', 'TODAY()', []],
	WEEKDAY: ['Day of the week as a number.', 'Día de la semana como número.', 'WEEKDAY(A2,2)', [serial, ['type', 'tipo', '1 Sun=1…Sat=7 (default), 2 Mon=1…Sun=7, 3 Mon=0…Sun=6.', '1 dom=1…sáb=7 (por defecto), 2 lun=1…dom=7, 3 lun=0…dom=6.', '?']]],
	WEEKNUM: ['Week number of the year.', 'Número de semana del año.', 'WEEKNUM(A2,2)', [serial, ['type', 'tipo', '1 weeks start on Sunday (default), 2 on Monday, 21 ISO.', '1 las semanas empiezan en domingo (por defecto), 2 en lunes, 21 ISO.', '?']]],
	WORKDAY: ['Date a number of working days after another.', 'Fecha varios días laborables después de otra.', 'WORKDAY(A2,10,F2:F10)', [start, ['days', 'días', 'Working days to add (negative to go back).', 'Días laborables que se suman (negativo para retroceder).'], holidays]],
	'WORKDAY.INTL': ['Date a number of working days after another, with a custom weekend.', 'Fecha varios días laborables después de otra, con un fin de semana a medida.', 'WORKDAY.INTL(A2,10,11)', [start, ['days', 'días', 'Working days to add.', 'Días laborables que se suman.'], weekend, holidays]],
	YEAR: ['Year of a date.', 'Año de una fecha.', 'YEAR(A2)', [serial]],
	YEARFRAC: ['Fraction of a year between two dates.', 'Fracción de año entre dos fechas.', 'YEARFRAC(A2,B2,1)', [start, end, basis]],

	// ---------- Finance ----------
	ACCRINT: [
		'Accrued interest of a security that pays periodic interest.',
		'Interés acumulado de un valor que paga intereses periódicos.',
		'ACCRINT(A2,B2,C2,0.05,1000,2)',
		[['issue', 'emisión', 'Issue date.', 'Fecha de emisión.'], ['first_interest', 'primer_interés', 'First interest date.', 'Fecha del primer interés.'], settlement, ['rate', 'tasa', 'Annual coupon rate.', 'Tasa de cupón anual.'], ['par', 'nominal', 'Par value (1000 by default).', 'Valor nominal (1000 por defecto).'], ['frequency', 'frecuencia', 'Payments per year: 1, 2 or 4.', 'Pagos por año: 1, 2 o 4.'], basis]
	],
	COUPDAYS: ['Days in the coupon period that contains the settlement date.', 'Días del período de cupón que contiene la fecha de liquidación.', 'COUPDAYS(A2,B2,2)', [settlement, maturity, ['frequency', 'frecuencia', 'Payments per year: 1, 2 or 4.', 'Pagos por año: 1, 2 o 4.'], basis]],
	CUMIPMT: [
		'Interest paid between two periods of a loan.',
		'Interés pagado entre dos períodos de un préstamo.',
		'CUMIPMT(0.05/12,360,200000,1,12,0)',
		[rate, nper, pv, ['start_period', 'período_inicial', 'First period.', 'Primer período.'], ['end_period', 'período_final', 'Last period.', 'Último período.'], ['end_or_beginning', 'tipo', '0 end of period, 1 beginning.', '0 al final del período, 1 al principio.']]
	],
	CUMPRINC: [
		'Principal paid between two periods of a loan.',
		'Capital pagado entre dos períodos de un préstamo.',
		'CUMPRINC(0.05/12,360,200000,1,12,0)',
		[rate, nper, pv, ['start_period', 'período_inicial', 'First period.', 'Primer período.'], ['end_period', 'período_final', 'Last period.', 'Último período.'], ['end_or_beginning', 'tipo', '0 end of period, 1 beginning.', '0 al final del período, 1 al principio.']]
	],
	DB: ['Depreciation for a period with the fixed-declining balance method.', 'Depreciación de un período por el método de saldo fijo decreciente.', 'DB(10000,1000,5,1)', [cost, salvage, life, per, ['month', 'mes', 'Months in the first year; 12 by default.', 'Meses del primer año; 12 por defecto.', '?']]],
	DDB: ['Depreciation for a period with the double-declining balance method.', 'Depreciación de un período por el método de doble saldo decreciente.', 'DDB(10000,1000,5,1)', [cost, salvage, life, per, ['factor', 'factor', 'Rate of decline; 2 by default.', 'Tasa de disminución; 2 por defecto.', '?']]],
	DISC: ['Discount rate of a security.', 'Tasa de descuento de un valor.', 'DISC(A2,B2,97.975,100)', [settlement, maturity, ['price', 'precio', 'Price per 100 of face value.', 'Precio por cada 100 de valor nominal.'], ['redemption', 'amortización', 'Redemption value per 100.', 'Valor de amortización por cada 100.'], basis]],
	DOLLARDE: ['Converts a fractional price (1.02 = 1 2/16) to decimal.', 'Convierte un precio en fracción (1,02 = 1 2/16) a decimal.', 'DOLLARDE(1.02,16)', [['fractional_dollar', 'moneda_fraccionaria', 'Price written as a fraction.', 'Precio escrito como fracción.'], ['fraction', 'fracción', 'Denominator of the fraction.', 'Denominador de la fracción.']]],
	DOLLARFR: ['Converts a decimal price to fractional notation.', 'Convierte un precio decimal a notación fraccionaria.', 'DOLLARFR(1.125,16)', [['decimal_dollar', 'moneda_decimal', 'Price in decimal.', 'Precio en decimal.'], ['fraction', 'fracción', 'Denominator of the fraction.', 'Denominador de la fracción.']]],
	EFFECT: ['Effective annual interest rate.', 'Tasa de interés anual efectiva.', 'EFFECT(0.05,12)', [['nominal_rate', 'tasa_nominal', 'Nominal annual rate.', 'Tasa nominal anual.'], ['periods_per_year', 'períodos_por_año', 'Compounding periods per year.', 'Períodos de capitalización por año.']]],
	FV: ['Future value of an investment with constant payments and rate.', 'Valor futuro de una inversión con pagos y tasa constantes.', 'FV(0.04/12,120,-200)', [rate, nper, pmt, [pv[0], pv[1], 'Value today; 0 by default.', 'Valor actual; 0 por defecto.', '?'], typeOpt]],
	FVSCHEDULE: ['Future value after applying a series of rates.', 'Valor futuro tras aplicar una serie de tasas.', 'FVSCHEDULE(1000,{0.05,0.04,0.06})', [['principal', 'capital', 'Present value.', 'Valor actual.'], ['schedule', 'tasas', 'Rates to apply, one per period.', 'Tasas que se aplican, una por período.']]],
	IPMT: ['Interest part of a loan payment for a period.', 'Parte de interés de un pago de un préstamo en un período.', 'IPMT(0.05/12,1,360,200000)', [rate, per, nper, pv, fvOpt, typeOpt]],
	IRR: ['Internal rate of return of a series of cash flows.', 'Tasa interna de retorno de una serie de flujos de caja.', 'IRR(B2:B8)', [['cashflow_amounts', 'flujos', 'Flows; the first is usually negative (the investment).', 'Flujos; el primero suele ser negativo (la inversión).'], ['rate_guess', 'estimación', 'Starting guess; 10% by default.', 'Estimación inicial; 10% por defecto.', '?']]],
	ISPMT: ['Interest paid in a period with equal principal payments.', 'Interés pagado en un período con amortizaciones de capital iguales.', 'ISPMT(0.05/12,1,36,8000000)', [rate, per, nper, pv]],
	MIRR: [
		'Modified internal rate of return.',
		'Tasa interna de retorno modificada.',
		'MIRR(B2:B8,0.1,0.12)',
		[['cashflow_amounts', 'flujos', 'Cash flows.', 'Flujos de caja.'], ['financing_rate', 'tasa_financiación', 'Rate paid on the money borrowed.', 'Tasa que se paga por el dinero prestado.'], ['reinvestment_return_rate', 'tasa_reinversión', 'Rate earned on reinvested flows.', 'Tasa que se obtiene al reinvertir los flujos.']]
	],
	NOMINAL: ['Nominal annual interest rate from the effective one.', 'Tasa de interés anual nominal a partir de la efectiva.', 'NOMINAL(0.0512,12)', [['effective_rate', 'tasa_efectiva', 'Effective annual rate.', 'Tasa anual efectiva.'], ['periods_per_year', 'períodos_por_año', 'Compounding periods per year.', 'Períodos de capitalización por año.']]],
	NPER: ['Number of periods to pay off a loan or reach a goal.', 'Número de períodos para saldar un préstamo o alcanzar una meta.', 'NPER(0.05/12,-1500,200000)', [rate, pmt, pv, fvOpt, typeOpt]],
	NPV: ['Net present value of future cash flows.', 'Valor neto actual de flujos de caja futuros.', 'NPV(0.08,B3:B8)+B2', [['discount', 'tasa_descuento', 'Discount rate per period.', 'Tasa de descuento por período.'], ['cashflow1', 'flujo1', 'First flow (one period from now).', 'Primer flujo (dentro de un período).'], ['cashflow2', 'flujo2', 'More flows.', 'Más flujos.', '?+']]],
	PDURATION: ['Periods needed for an investment to reach a value.', 'Períodos necesarios para que una inversión alcance un valor.', 'PDURATION(0.025,2000,2200)', [rate, pv, ['future_value', 'valor_futuro', 'Value to reach.', 'Valor que se quiere alcanzar.']]],
	PMT: ['Payment per period of a loan with constant payments and rate.', 'Pago por período de un préstamo con pagos y tasa constantes.', 'PMT(0.05/12,360,200000)', [rate, nper, pv, fvOpt, typeOpt]],
	PPMT: ['Principal part of a loan payment for a period.', 'Parte de capital de un pago de un préstamo en un período.', 'PPMT(0.05/12,1,360,200000)', [rate, per, nper, pv, fvOpt, typeOpt]],
	PRICEDISC: ['Price per 100 of a discounted security.', 'Precio por cada 100 de un valor con descuento.', 'PRICEDISC(A2,B2,0.0525,100)', [settlement, maturity, ['discount', 'descuento', 'Discount rate.', 'Tasa de descuento.'], ['redemption', 'amortización', 'Redemption value per 100.', 'Valor de amortización por cada 100.'], basis]],
	PV: ['Present value of an investment with constant payments.', 'Valor actual de una inversión con pagos constantes.', 'PV(0.05/12,240,-1000)', [rate, nper, pmt, fvOpt, typeOpt]],
	RATE: ['Interest rate per period of an annuity.', 'Tasa de interés por período de una anualidad.', 'RATE(48,-200,8000)*12', [nper, pmt, pv, fvOpt, typeOpt, ['rate_guess', 'estimación', 'Starting guess; 10% by default.', 'Estimación inicial; 10% por defecto.', '?']]],
	RRI: ['Equivalent interest rate for the growth of an investment.', 'Tasa de interés equivalente al crecimiento de una inversión.', 'RRI(10,10000,20000)', [['number_of_periods', 'núm_períodos', 'Number of periods.', 'Número de períodos.'], pv, ['future_value', 'valor_futuro', 'Final value.', 'Valor final.']]],
	SLN: ['Straight-line depreciation for one period.', 'Depreciación lineal de un período.', 'SLN(30000,7500,10)', [cost, salvage, life]],
	SYD: ['Sum-of-years’ digits depreciation for a period.', 'Depreciación por suma de dígitos de los años en un período.', 'SYD(30000,7500,10,1)', [cost, salvage, life, per]],
	TBILLEQ: ['Bond-equivalent yield of a Treasury bill.', 'Rendimiento equivalente a un bono de una letra del Tesoro.', 'TBILLEQ(A2,B2,0.0914)', [settlement, maturity, ['discount', 'descuento', 'Discount rate.', 'Tasa de descuento.']]],
	TBILLPRICE: ['Price per 100 of a Treasury bill.', 'Precio por cada 100 de una letra del Tesoro.', 'TBILLPRICE(A2,B2,0.09)', [settlement, maturity, ['discount', 'descuento', 'Discount rate.', 'Tasa de descuento.']]],
	TBILLYIELD: ['Yield of a Treasury bill.', 'Rendimiento de una letra del Tesoro.', 'TBILLYIELD(A2,B2,98.45)', [settlement, maturity, ['price', 'precio', 'Price per 100.', 'Precio por cada 100.']]],
	XIRR: ['Internal rate of return of flows on given dates.', 'Tasa interna de retorno de flujos en fechas concretas.', 'XIRR(B2:B6,A2:A6)', [['cashflow_amounts', 'flujos', 'Cash flows.', 'Flujos de caja.'], ['cashflow_dates', 'fechas', 'Date of each flow.', 'Fecha de cada flujo.'], ['rate_guess', 'estimación', 'Starting guess; 10% by default.', 'Estimación inicial; 10% por defecto.', '?']]],
	XNPV: ['Net present value of flows on given dates.', 'Valor neto actual de flujos en fechas concretas.', 'XNPV(0.09,B2:B6,A2:A6)', [['discount', 'tasa_descuento', 'Annual discount rate.', 'Tasa de descuento anual.'], ['cashflow_amounts', 'flujos', 'Cash flows.', 'Flujos de caja.'], ['cashflow_dates', 'fechas', 'Date of each flow.', 'Fecha de cada flujo.']]],

	// ---------- Database ----------
	DAVERAGE: dfn('Average of a column for the rows that meet criteria.', 'Promedio de una columna en las filas que cumplen criterios.', 'DAVERAGE'),
	DCOUNT: dfn('Counts the numbers of a column in the rows that meet criteria.', 'Cuenta los números de una columna en las filas que cumplen criterios.', 'DCOUNT'),
	DCOUNTA: dfn('Counts the non-empty cells of a column in the rows that meet criteria.', 'Cuenta las celdas no vacías de una columna en las filas que cumplen criterios.', 'DCOUNTA'),
	DGET: dfn('The single value of a column in the row that meets criteria.', 'El único valor de una columna en la fila que cumple criterios.', 'DGET'),
	DMAX: dfn('Largest value of a column in the rows that meet criteria.', 'El mayor valor de una columna en las filas que cumplen criterios.', 'DMAX'),
	DMIN: dfn('Smallest value of a column in the rows that meet criteria.', 'El menor valor de una columna en las filas que cumplen criterios.', 'DMIN'),
	DPRODUCT: dfn('Product of a column in the rows that meet criteria.', 'Producto de una columna en las filas que cumplen criterios.', 'DPRODUCT'),
	DSTDEV: dfn('Sample standard deviation of a column in the rows that meet criteria.', 'Desviación estándar de muestra de una columna en las filas que cumplen criterios.', 'DSTDEV'),
	DSTDEVP: dfn('Population standard deviation of a column in the rows that meet criteria.', 'Desviación estándar de población de una columna en las filas que cumplen criterios.', 'DSTDEVP'),
	DSUM: dfn('Sum of a column in the rows that meet criteria.', 'Suma de una columna en las filas que cumplen criterios.', 'DSUM'),
	DVAR: dfn('Sample variance of a column in the rows that meet criteria.', 'Varianza de muestra de una columna en las filas que cumplen criterios.', 'DVAR'),
	DVARP: dfn('Population variance of a column in the rows that meet criteria.', 'Varianza de población de una columna en las filas que cumplen criterios.', 'DVARP')
};
