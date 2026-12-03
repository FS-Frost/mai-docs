// Human description of a validation rule, in the UI language (error toasts, triangle tooltip, rules panel).
import type { Locale } from '../i18n/detect.ts';
import { t } from '../i18n/index.svelte.ts';
import { displayText } from './format.ts';
import { fromCanonical } from './formula/locale.ts';
import type { ValidationRule } from './validation.ts';

const num = (n: number | undefined, locale: Locale) => (n === undefined ? '' : displayText(n, undefined, locale));
const date = (n: number | undefined, locale: Locale) => (n === undefined ? '' : displayText(n, locale === 'es' ? 'dd/mm/yyyy' : 'm/d/yyyy', locale));

export function describeRule(rule: ValidationRule, locale: Locale): string {
	const v = t().validation;
	switch (rule.kind) {
		case 'list':
			return v.descList(rule.items.join(', '));
		case 'listRange':
			return v.descListRange(rule.range);
		case 'checkbox':
			return v.checkbox;
		case 'number':
			return v.descNumber(v.ops[rule.op], num(rule.a, locale), num(rule.b, locale));
		case 'date':
			return rule.op === 'valid' ? v.descDateValid : v.descDate(v.dateOps[rule.op], date(rule.a, locale), date(rule.b, locale));
		case 'text':
			return v.descText(v.textOps[rule.op], rule.value ?? '');
		case 'formula':
			return v.descFormula(`=${fromCanonical(rule.f, locale)}`);
	}
}
