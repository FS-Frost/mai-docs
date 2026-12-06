// Templates for "New file" (pure): documents, spreadsheets and presentations, written in the UI language.
import type { JSONContent } from '@tiptap/core';
import type { Locale } from '../i18n/detect.ts';
import { newDocContent, type DocContent } from '../docs/model.ts';
import { cellKey } from '../sheets/addr.ts';
import { newWorkbook, styleIndex, toContent, type CellStyle, type Workbook, type WorkbookContent } from '../sheets/model.ts';
import { newSlide } from '../slides/layouts.ts';
import { textDoc, type LayoutKind, type Placeholder, type ShapeEl, type SlidesContent } from '../slides/model.ts';
import { themeById } from '../slides/themes.ts';
import { dateSerial } from '../sheets/values.ts';
import { newMdContent, type MdContent } from '../md/model.ts';

export type TemplateKind = 'doc' | 'sheet' | 'slides' | 'md';
export type Template = { id: string; kind: TemplateKind; name: (es: boolean) => string; desc: (es: boolean) => string; build: (locale: Locale) => unknown };

// ---------- Documents ----------

const text = (t: string, marks?: string[]): JSONContent => ({ type: 'text', text: t, ...(marks ? { marks: marks.map((m) => ({ type: m })) } : {}) });
const p = (...parts: (string | JSONContent)[]): JSONContent => ({ type: 'paragraph', content: parts.filter((x) => x !== '').map((x) => (typeof x === 'string' ? text(x) : x)) });
const h = (level: 1 | 2 | 3, t: string): JSONContent => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const ul = (items: string[]): JSONContent => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
const tasks = (items: string[]): JSONContent => ({ type: 'taskList', content: items.map((i) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(i)] })) });
const table = (rows: string[][]): JSONContent => ({
	type: 'table',
	content: rows.map((r, i) => ({ type: 'tableRow', content: r.map((c) => ({ type: i === 0 ? 'tableHeader' : 'tableCell', content: [p(c)] })) }))
});
const doc = (locale: Locale, content: JSONContent[]): DocContent => newDocContent(locale, { type: 'doc', content });

const DOCS: Template[] = [
	{
		id: 'doc-report',
		kind: 'doc',
		name: (es) => (es ? 'Informe' : 'Report'),
		desc: (es) => (es ? 'Resumen, contexto, resultados y próximos pasos' : 'Summary, background, findings and next steps'),
		build: (l) => {
			const es = l === 'es';
			return doc(l, [
				h(1, es ? 'Título del informe' : 'Report title'),
				p(text(es ? 'Autor · Fecha' : 'Author · Date', ['italic'])),
				h(2, es ? 'Resumen' : 'Summary'),
				p(es ? 'Escribe aquí en dos o tres frases lo más importante del informe.' : 'Write the key points of the report in two or three sentences.'),
				h(2, es ? 'Contexto' : 'Background'),
				p(es ? 'Explica la situación y por qué es relevante.' : 'Explain the situation and why it matters.'),
				h(2, es ? 'Resultados' : 'Findings'),
				ul(es ? ['Primer resultado', 'Segundo resultado', 'Tercer resultado'] : ['First finding', 'Second finding', 'Third finding']),
				table(es ? [['Indicador', 'Antes', 'Después'], ['Ventas', '100', '120'], ['Clientes', '40', '52']] : [['Metric', 'Before', 'After'], ['Sales', '100', '120'], ['Customers', '40', '52']]),
				h(2, es ? 'Próximos pasos' : 'Next steps'),
				tasks(es ? ['Acción 1', 'Acción 2'] : ['Action 1', 'Action 2'])
			]);
		}
	},
	{
		id: 'doc-letter',
		kind: 'doc',
		name: (es) => (es ? 'Carta' : 'Letter'),
		desc: (es) => (es ? 'Carta formal con remitente y firma' : 'Formal letter with sender and signature'),
		build: (l) => {
			const es = l === 'es';
			return doc(l, [
				p(text(es ? 'Tu nombre' : 'Your name', ['bold'])),
				p(es ? 'Dirección · Teléfono · Correo' : 'Address · Phone · Email'),
				p(''),
				p(es ? 'Ciudad, fecha' : 'City, date'),
				p(''),
				p(es ? 'Nombre del destinatario' : 'Recipient name'),
				p(es ? 'Cargo · Organización' : 'Title · Organization'),
				p(''),
				p(es ? 'Estimado/a:' : 'Dear …,'),
				p(es ? 'Primer párrafo: el motivo de la carta.' : 'First paragraph: why you are writing.'),
				p(es ? 'Segundo párrafo: los detalles.' : 'Second paragraph: the details.'),
				p(es ? 'Tercer párrafo: lo que esperas como respuesta.' : 'Third paragraph: what you expect next.'),
				p(''),
				p(es ? 'Atentamente,' : 'Sincerely,'),
				p(''),
				p(text(es ? 'Tu nombre' : 'Your name', ['bold']))
			]);
		}
	},
	{
		id: 'doc-cv',
		kind: 'doc',
		name: (es) => (es ? 'Currículum' : 'Résumé'),
		desc: (es) => (es ? 'Perfil, experiencia, estudios y habilidades' : 'Profile, experience, education and skills'),
		build: (l) => {
			const es = l === 'es';
			return doc(l, [
				h(1, es ? 'Nombre Apellido' : 'First Last'),
				p(es ? 'Cargo deseado · Ciudad · correo@ejemplo.com · +56 9 0000 0000' : 'Desired role · City · email@example.com · +1 555 000 0000'),
				h(2, es ? 'Perfil' : 'Profile'),
				p(es ? 'Dos o tres frases sobre ti y lo que aportas.' : 'Two or three sentences about you and what you bring.'),
				h(2, es ? 'Experiencia' : 'Experience'),
				h(3, es ? 'Cargo — Empresa (2022–hoy)' : 'Role — Company (2022–present)'),
				ul(es ? ['Logro medible', 'Responsabilidad principal'] : ['Measurable achievement', 'Main responsibility']),
				h(3, es ? 'Cargo — Empresa (2019–2022)' : 'Role — Company (2019–2022)'),
				ul(es ? ['Logro medible', 'Responsabilidad principal'] : ['Measurable achievement', 'Main responsibility']),
				h(2, es ? 'Estudios' : 'Education'),
				p(es ? 'Título — Institución (año)' : 'Degree — Institution (year)'),
				h(2, es ? 'Habilidades' : 'Skills'),
				ul(es ? ['Habilidad 1', 'Habilidad 2', 'Idiomas: español (nativo), inglés (avanzado)'] : ['Skill 1', 'Skill 2', 'Languages: English (native), Spanish (intermediate)'])
			]);
		}
	},
	{
		id: 'doc-minutes',
		kind: 'doc',
		name: (es) => (es ? 'Acta de reunión' : 'Meeting notes'),
		desc: (es) => (es ? 'Asistentes, temas, acuerdos y tareas' : 'Attendees, agenda, decisions and action items'),
		build: (l) => {
			const es = l === 'es';
			return doc(l, [
				h(1, es ? 'Reunión: tema' : 'Meeting: topic'),
				p(text(es ? 'Fecha:' : 'Date:', ['bold']), es ? ' día, hora' : ' day, time'),
				p(text(es ? 'Asistentes:' : 'Attendees:', ['bold']), es ? ' nombres' : ' names'),
				h(2, es ? 'Temas' : 'Agenda'),
				ul(es ? ['Tema 1', 'Tema 2'] : ['Topic 1', 'Topic 2']),
				h(2, es ? 'Acuerdos' : 'Decisions'),
				ul(es ? ['Acuerdo 1'] : ['Decision 1']),
				h(2, es ? 'Tareas' : 'Action items'),
				table(es ? [['Tarea', 'Responsable', 'Fecha'], ['', '', ''], ['', '', '']] : [['Task', 'Owner', 'Due'], ['', '', ''], ['', '', '']])
			]);
		}
	}
];

// ---------- Spreadsheets ----------

function sheetBuilder(name: string) {
	const wb: Workbook = newWorkbook(name);
	const s = wb.sheets[0];
	const st = (x: CellStyle) => styleIndex(wb, x);
	const set = (r: number, c: number, v: string | number | boolean | null, style?: CellStyle, f?: string) => {
		s.cells.set(cellKey(r, c), { ...(f ? { f } : { v }), ...(style ? { s: st(style) } : {}) });
	};
	return { wb, s, set, st };
}

const HEAD: CellStyle = { bold: true, fill: '#e8eaed' };
const MONEY = '"$"#,##0';

const SHEETS: Template[] = [
	{
		id: 'sheet-budget',
		kind: 'sheet',
		name: (es) => (es ? 'Presupuesto mensual' : 'Monthly budget'),
		desc: (es) => (es ? 'Ingresos, gastos y saldo con totales' : 'Income, expenses and balance with totals'),
		build: (l) => {
			const es = l === 'es';
			const { wb, s, set } = sheetBuilder(es ? 'Presupuesto' : 'Budget');
			set(0, 0, es ? 'Concepto' : 'Item', HEAD);
			set(0, 1, es ? 'Categoría' : 'Category', HEAD);
			set(0, 2, es ? 'Monto' : 'Amount', { ...HEAD, hAlign: 'right' });
			const rows: [string, string, number][] = es
				? [['Sueldo', 'Ingreso', 1500000], ['Arriendo', 'Gasto', -450000], ['Supermercado', 'Gasto', -250000], ['Transporte', 'Gasto', -60000], ['Servicios', 'Gasto', -80000]]
				: [['Salary', 'Income', 4000], ['Rent', 'Expense', -1500], ['Groceries', 'Expense', -500], ['Transport', 'Expense', -150], ['Utilities', 'Expense', -200]];
			rows.forEach(([a, b, c], i) => {
				set(i + 1, 0, a);
				set(i + 1, 1, b);
				set(i + 1, 2, c, { numFmt: MONEY });
			});
			const last = rows.length + 1;
			set(last + 1, 1, es ? 'Ingresos' : 'Income', { bold: true });
			set(last + 1, 2, null, { bold: true, numFmt: MONEY }, `SUMIF(C2:C${last},">0")`);
			set(last + 2, 1, es ? 'Gastos' : 'Expenses', { bold: true });
			set(last + 2, 2, null, { bold: true, numFmt: MONEY }, `SUMIF(C2:C${last},"<0")`);
			set(last + 3, 1, es ? 'Saldo' : 'Balance', { bold: true, fill: '#b7e1cd' });
			set(last + 3, 2, null, { bold: true, fill: '#b7e1cd', numFmt: MONEY }, `C${last + 2}+C${last + 3}`);
			s.colWidths.set(0, 180);
			s.colWidths.set(1, 120);
			s.colWidths.set(2, 120);
			s.freeze = { rows: 1, cols: 0 };
			s.condFormats = [{ id: crypto.randomUUID(), ranges: [{ r1: 1, c1: 2, r2: last, c2: 2 }], type: 'single', cond: { kind: 'number', op: 'lt', a: 0 }, style: { color: '#c5221f' } }];
			return toContent(wb);
		}
	},
	{
		id: 'sheet-tasks',
		kind: 'sheet',
		name: (es) => (es ? 'Lista de tareas' : 'Task list'),
		desc: (es) => (es ? 'Casillas, estado con desplegable y fechas' : 'Checkboxes, status dropdown and dates'),
		build: (l) => {
			const es = l === 'es';
			const { wb, s, set } = sheetBuilder(es ? 'Tareas' : 'Tasks');
			const heads = es ? ['Hecho', 'Tarea', 'Responsable', 'Estado', 'Fecha límite'] : ['Done', 'Task', 'Owner', 'Status', 'Due date'];
			heads.forEach((x, c) => set(0, c, x, HEAD));
			const status = es ? ['Pendiente', 'En curso', 'Lista'] : ['To do', 'In progress', 'Done'];
			const today = dateSerial(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
			const items = es ? ['Definir objetivos', 'Revisar presupuesto', 'Preparar presentación'] : ['Define goals', 'Review budget', 'Prepare deck'];
			items.forEach((x, i) => {
				set(i + 1, 0, false);
				set(i + 1, 1, x);
				set(i + 1, 3, status[0]);
				set(i + 1, 4, today + 7 * (i + 1), { numFmt: l === 'es' ? 'dd/mm/yyyy' : 'm/d/yyyy' });
			});
			s.colWidths.set(1, 220);
			s.colWidths.set(2, 130);
			s.colWidths.set(3, 120);
			s.freeze = { rows: 1, cols: 0 };
			s.validations = [
				{ id: crypto.randomUUID(), ranges: [{ r1: 1, c1: 0, r2: 49, c2: 0 }], rule: { kind: 'checkbox' }, reject: false },
				{ id: crypto.randomUUID(), ranges: [{ r1: 1, c1: 3, r2: 49, c2: 3 }], rule: { kind: 'list', items: status, colors: { [status[0]]: '#e8eaed', [status[1]]: '#fce8b2', [status[2]]: '#b7e1cd' } }, reject: true },
				{ id: crypto.randomUUID(), ranges: [{ r1: 1, c1: 4, r2: 49, c2: 4 }], rule: { kind: 'date', op: 'valid' }, reject: false }
			];
			s.condFormats = [{ id: crypto.randomUUID(), ranges: [{ r1: 1, c1: 0, r2: 49, c2: 4 }], type: 'single', cond: { kind: 'formula', f: '$A2=TRUE' }, style: { color: '#80868b', strike: true } }];
			return toContent(wb);
		}
	},
	{
		id: 'sheet-schedule',
		kind: 'sheet',
		name: (es) => (es ? 'Horario semanal' : 'Weekly schedule'),
		desc: (es) => (es ? 'Horas por días de la semana' : 'Hours by day of the week'),
		build: (l) => {
			const es = l === 'es';
			const { wb, s, set } = sheetBuilder(es ? 'Horario' : 'Schedule');
			const days = es ? ['Hora', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] : ['Time', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
			days.forEach((d, c) => set(0, c, d, { ...HEAD, hAlign: 'center' }));
			for (let i = 0; i < 14; i++) set(i + 1, 0, (8 + i) / 24, { bold: true, numFmt: 'H:mm', fill: '#f8f9fa' });
			for (let c = 1; c < 8; c++) s.colWidths.set(c, 120);
			s.freeze = { rows: 1, cols: 1 };
			return toContent(wb);
		}
	}
];

// ---------- Presentations ----------

function deck(theme: string, slides: { layout: LayoutKind; texts: Partial<Record<Placeholder, string>>; bullets?: Placeholder[]; notes?: string }[]): SlidesContent {
	const c: SlidesContent = { v: 1, size: { w: 1280, h: 720 }, theme: themeById(theme), slides: [] };
	for (const def of slides) {
		const s = newSlide(c, def.layout);
		for (const el of s.elements) {
			if (el.kind !== 'shape' || !el.ph) continue;
			const t = def.texts[el.ph];
			if (t) (el as ShapeEl).text = textDoc(t, def.bullets?.includes(el.ph) ? 'bullet' : undefined);
		}
		if (def.notes) s.notes = def.notes;
		c.slides.push(s);
	}
	return c;
}

const SLIDES: Template[] = [
	{
		id: 'slides-proposal',
		kind: 'slides',
		name: (es) => (es ? 'Propuesta' : 'Proposal'),
		desc: (es) => (es ? 'Problema, solución, plan y costo' : 'Problem, solution, plan and cost'),
		build: (l) => {
			const es = l === 'es';
			return deck('ocean', [
				{ layout: 'title', texts: { title: es ? 'Nombre de la propuesta' : 'Proposal name', subtitle: es ? 'Cliente · Fecha' : 'Client · Date' } },
				{ layout: 'titleBody', texts: { title: es ? 'El problema' : 'The problem', body: es ? 'Qué duele hoy\nA quién afecta\nCuánto cuesta no resolverlo' : 'What hurts today\nWho it affects\nWhat it costs to ignore it' }, bullets: ['body'] },
				{ layout: 'titleBody', texts: { title: es ? 'Nuestra solución' : 'Our solution', body: es ? 'Idea principal\nCómo funciona\nPor qué nosotros' : 'Main idea\nHow it works\nWhy us' }, bullets: ['body'] },
				{ layout: 'twoCol', texts: { title: es ? 'Plan' : 'Plan', body: es ? 'Fase 1: …\nFase 2: …' : 'Phase 1: …\nPhase 2: …', body2: es ? 'Entregables\nPlazos' : 'Deliverables\nTimeline' }, bullets: ['body', 'body2'] },
				{ layout: 'titleBody', texts: { title: es ? 'Inversión' : 'Investment', body: es ? 'Costo total\nForma de pago\nQué incluye' : 'Total cost\nPayment terms\nWhat is included' }, bullets: ['body'] },
				{ layout: 'section', texts: { title: es ? '¡Gracias!' : 'Thank you!', subtitle: es ? 'Contacto' : 'Contact' } }
			]);
		}
	},
	{
		id: 'slides-report',
		kind: 'slides',
		name: (es) => (es ? 'Informe de resultados' : 'Results report'),
		desc: (es) => (es ? 'Resumen, cifras clave, logros y próximos pasos' : 'Summary, key figures, wins and next steps'),
		build: (l) => {
			const es = l === 'es';
			return deck('simple', [
				{ layout: 'title', texts: { title: es ? 'Resultados del trimestre' : 'Quarterly results', subtitle: es ? 'Equipo · Período' : 'Team · Period' } },
				{ layout: 'titleBody', texts: { title: es ? 'Resumen' : 'Summary', body: es ? 'Lo más importante en tres puntos' : 'The key points in three bullets' }, bullets: ['body'] },
				{ layout: 'twoCol', texts: { title: es ? 'Cifras clave' : 'Key figures', body: es ? 'Ventas: +12 %\nClientes: +30' : 'Sales: +12%\nCustomers: +30', body2: es ? 'Costos: −5 %\nSatisfacción: 4,6/5' : 'Costs: −5%\nSatisfaction: 4.6/5' }, bullets: ['body', 'body2'] },
				{ layout: 'titleBody', texts: { title: es ? 'Logros' : 'Wins', body: es ? 'Logro 1\nLogro 2' : 'Win 1\nWin 2' }, bullets: ['body'] },
				{ layout: 'titleBody', texts: { title: es ? 'Próximos pasos' : 'Next steps', body: es ? 'Paso 1\nPaso 2' : 'Step 1\nStep 2' }, bullets: ['body'] }
			]);
		}
	},
	{
		id: 'slides-pitch',
		kind: 'slides',
		name: (es) => (es ? 'Pitch' : 'Pitch deck'),
		desc: (es) => (es ? 'Para presentar una idea o un emprendimiento' : 'To present an idea or a startup'),
		build: (l) => {
			const es = l === 'es';
			return deck('dark', [
				{ layout: 'title', texts: { title: es ? 'Nombre del proyecto' : 'Project name', subtitle: es ? 'Una frase que lo explica' : 'One sentence that explains it' } },
				{ layout: 'titleBody', texts: { title: es ? 'Problema' : 'Problem', body: es ? 'El problema en una frase' : 'The problem in one sentence' } },
				{ layout: 'titleBody', texts: { title: es ? 'Solución' : 'Solution', body: es ? 'Cómo lo resolvemos' : 'How we solve it' } },
				{ layout: 'titleBody', texts: { title: es ? 'Mercado' : 'Market', body: es ? 'Tamaño\nClientes objetivo\nCompetencia' : 'Size\nTarget customers\nCompetition' }, bullets: ['body'] },
				{ layout: 'titleBody', texts: { title: es ? 'Modelo de negocio' : 'Business model', body: es ? 'Cómo ganamos dinero' : 'How we make money' } },
				{ layout: 'titleBody', texts: { title: es ? 'Equipo' : 'Team', body: es ? 'Quiénes somos' : 'Who we are' } },
				{ layout: 'section', texts: { title: es ? 'Lo que buscamos' : 'The ask', subtitle: es ? 'Inversión · Alianzas' : 'Investment · Partners' } }
			]);
		}
	}
];

// ---------- Markdown ----------

const MD: Template[] = [
	{
		id: 'md-readme',
		kind: 'md',
		name: () => 'README',
		desc: (es) => (es ? 'Presentación de un proyecto: qué es, cómo instalarlo y usarlo.' : 'Project introduction: what it is, how to install and use it.'),
		build: (locale) =>
			newMdContent(
				locale === 'es'
					? `# Nombre del proyecto\n\nUna frase que explique qué hace y para quién es.\n\n## Funciones\n\n- Primera función\n- Segunda función\n- Tercera función\n\n## Instalación\n\n\`\`\`bash\nnpm install nombre-del-proyecto\n\`\`\`\n\n## Uso\n\n\`\`\`js\nimport { ejemplo } from 'nombre-del-proyecto';\n\nejemplo();\n\`\`\`\n\n## Configuración\n\n| Opción | Valor por defecto | Descripción |\n| ------ | ----------------- | ----------- |\n| \`modo\` | \`normal\` | Cómo se comporta |\n| \`idioma\` | \`es\` | Idioma de los mensajes |\n\n## Contribuir\n\n1. Haz un fork del repositorio.\n2. Crea una rama para tu cambio.\n3. Abre una solicitud de cambios.\n\n## Licencia\n\nMIT\n`
					: `# Project name\n\nOne sentence that says what it does and who it is for.\n\n## Features\n\n- First feature\n- Second feature\n- Third feature\n\n## Installation\n\n\`\`\`bash\nnpm install project-name\n\`\`\`\n\n## Usage\n\n\`\`\`js\nimport { example } from 'project-name';\n\nexample();\n\`\`\`\n\n## Configuration\n\n| Option | Default | Description |\n| ------ | ------- | ----------- |\n| \`mode\` | \`normal\` | How it behaves |\n| \`lang\` | \`en\` | Language of the messages |\n\n## Contributing\n\n1. Fork the repository.\n2. Create a branch for your change.\n3. Open a pull request.\n\n## License\n\nMIT\n`
			)
	},
	{
		id: 'md-notes',
		kind: 'md',
		name: (es) => (es ? 'Notas de reunión' : 'Meeting notes'),
		desc: (es) => (es ? 'Asistentes, temas, decisiones y tareas con casillas.' : 'Attendees, topics, decisions and tasks with checkboxes.'),
		build: (locale) =>
			newMdContent(
				locale === 'es'
					? `# Reunión: tema\n\n**Fecha:** ${today(locale)}  \n**Asistentes:** Ana, Luis, Marta\n\n## Temas\n\n1. Estado del proyecto\n2. Próximos pasos\n3. Varios\n\n## Notas\n\n- \n\n## Decisiones\n\n- \n\n## Tareas\n\n- [ ] Tarea — responsable — fecha\n- [ ] Tarea — responsable — fecha\n`
					: `# Meeting: topic\n\n**Date:** ${today(locale)}  \n**Attendees:** Ann, Luke, Mary\n\n## Topics\n\n1. Project status\n2. Next steps\n3. Other\n\n## Notes\n\n- \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] Task — owner — date\n- [ ] Task — owner — date\n`
			)
	},
	{
		id: 'md-journal',
		kind: 'md',
		name: (es) => (es ? 'Diario y tareas' : 'Journal and to-dos'),
		desc: (es) => (es ? 'Una página por día: prioridades, tareas y notas.' : 'One page per day: priorities, to-dos and notes.'),
		build: (locale) =>
			newMdContent(
				locale === 'es'
					? `# ${today(locale)}\n\n## Prioridades\n\n1. \n2. \n3. \n\n## Tareas\n\n- [ ] \n- [ ] \n- [x] Ejemplo de tarea hecha\n\n## Notas\n\n> Una idea o cita para recordar.\n\n---\n\n## Mañana\n\n- \n`
					: `# ${today(locale)}\n\n## Priorities\n\n1. \n2. \n3. \n\n## To-dos\n\n- [ ] \n- [ ] \n- [x] Example of a finished task\n\n## Notes\n\n> An idea or a quote to remember.\n\n---\n\n## Tomorrow\n\n- \n`
			)
	}
];

const today = (locale: Locale) => new Date().toLocaleDateString(locale === 'es' ? 'es' : 'en', { day: 'numeric', month: 'long', year: 'numeric' });

export const TEMPLATES: Template[] = [...DOCS, ...SHEETS, ...SLIDES, ...MD];
export const templatesOf = (kind: TemplateKind) => TEMPLATES.filter((t) => t.kind === kind);
export type TemplateContent = DocContent | WorkbookContent | SlidesContent | MdContent;
