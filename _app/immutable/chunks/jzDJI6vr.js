import{r as e}from"./BCiCTKAo.js";import{r as t}from"./BVekXemP.js";import{C as n,L as r,c as i,f as a,m as o}from"./D-NeYm1P.js";import{r as s}from"./BAjXc6ky.js";import{h as c}from"./BsjhwMQk.js";import{n as l}from"./DsG58Z41.js";import{o as u}from"./CqUNOfEX.js";var d=e({TEMPLATES:()=>O}),f=(e,t)=>({type:`text`,text:e,...t?{marks:t.map(e=>({type:e}))}:{}}),p=(...e)=>({type:`paragraph`,content:e.filter(e=>e!==``).map(e=>typeof e==`string`?f(e):e)}),m=(e,t)=>({type:`heading`,attrs:{level:e},content:[f(t)]}),h=e=>({type:`bulletList`,content:e.map(e=>({type:`listItem`,content:[p(e)]}))}),g=e=>({type:`taskList`,content:e.map(e=>({type:`taskItem`,attrs:{checked:!1},content:[p(e)]}))}),_=e=>({type:`table`,content:e.map((e,t)=>({type:`tableRow`,content:e.map(e=>({type:t===0?`tableHeader`:`tableCell`,content:[p(e)]}))}))}),v=(e,n)=>t(e,{type:`doc`,content:n}),y=[{id:`doc-report`,kind:`doc`,name:e=>e?`Informe`:`Report`,desc:e=>e?`Resumen, contexto, resultados y próximos pasos`:`Summary, background, findings and next steps`,build:e=>{let t=e===`es`;return v(e,[m(1,t?`Título del informe`:`Report title`),p(f(t?`Autor · Fecha`:`Author · Date`,[`italic`])),m(2,t?`Resumen`:`Summary`),p(t?`Escribe aquí en dos o tres frases lo más importante del informe.`:`Write the key points of the report in two or three sentences.`),m(2,t?`Contexto`:`Background`),p(t?`Explica la situación y por qué es relevante.`:`Explain the situation and why it matters.`),m(2,t?`Resultados`:`Findings`),h(t?[`Primer resultado`,`Segundo resultado`,`Tercer resultado`]:[`First finding`,`Second finding`,`Third finding`]),_(t?[[`Indicador`,`Antes`,`Después`],[`Ventas`,`100`,`120`],[`Clientes`,`40`,`52`]]:[[`Metric`,`Before`,`After`],[`Sales`,`100`,`120`],[`Customers`,`40`,`52`]]),m(2,t?`Próximos pasos`:`Next steps`),g(t?[`Acción 1`,`Acción 2`]:[`Action 1`,`Action 2`])])}},{id:`doc-letter`,kind:`doc`,name:e=>e?`Carta`:`Letter`,desc:e=>e?`Carta formal con remitente y firma`:`Formal letter with sender and signature`,build:e=>{let t=e===`es`;return v(e,[p(f(t?`Tu nombre`:`Your name`,[`bold`])),p(t?`Dirección · Teléfono · Correo`:`Address · Phone · Email`),p(``),p(t?`Ciudad, fecha`:`City, date`),p(``),p(t?`Nombre del destinatario`:`Recipient name`),p(t?`Cargo · Organización`:`Title · Organization`),p(``),p(t?`Estimado/a:`:`Dear …,`),p(t?`Primer párrafo: el motivo de la carta.`:`First paragraph: why you are writing.`),p(t?`Segundo párrafo: los detalles.`:`Second paragraph: the details.`),p(t?`Tercer párrafo: lo que esperas como respuesta.`:`Third paragraph: what you expect next.`),p(``),p(t?`Atentamente,`:`Sincerely,`),p(``),p(f(t?`Tu nombre`:`Your name`,[`bold`]))])}},{id:`doc-cv`,kind:`doc`,name:e=>e?`Currículum`:`Résumé`,desc:e=>e?`Perfil, experiencia, estudios y habilidades`:`Profile, experience, education and skills`,build:e=>{let t=e===`es`;return v(e,[m(1,t?`Nombre Apellido`:`First Last`),p(t?`Cargo deseado · Ciudad · correo@ejemplo.com · +56 9 0000 0000`:`Desired role · City · email@example.com · +1 555 000 0000`),m(2,t?`Perfil`:`Profile`),p(t?`Dos o tres frases sobre ti y lo que aportas.`:`Two or three sentences about you and what you bring.`),m(2,t?`Experiencia`:`Experience`),m(3,t?`Cargo — Empresa (2022–hoy)`:`Role — Company (2022–present)`),h(t?[`Logro medible`,`Responsabilidad principal`]:[`Measurable achievement`,`Main responsibility`]),m(3,t?`Cargo — Empresa (2019–2022)`:`Role — Company (2019–2022)`),h(t?[`Logro medible`,`Responsabilidad principal`]:[`Measurable achievement`,`Main responsibility`]),m(2,t?`Estudios`:`Education`),p(t?`Título — Institución (año)`:`Degree — Institution (year)`),m(2,t?`Habilidades`:`Skills`),h(t?[`Habilidad 1`,`Habilidad 2`,`Idiomas: español (nativo), inglés (avanzado)`]:[`Skill 1`,`Skill 2`,`Languages: English (native), Spanish (intermediate)`])])}},{id:`doc-minutes`,kind:`doc`,name:e=>e?`Acta de reunión`:`Meeting notes`,desc:e=>e?`Asistentes, temas, acuerdos y tareas`:`Attendees, agenda, decisions and action items`,build:e=>{let t=e===`es`;return v(e,[m(1,t?`Reunión: tema`:`Meeting: topic`),p(f(t?`Fecha:`:`Date:`,[`bold`]),t?` día, hora`:` day, time`),p(f(t?`Asistentes:`:`Attendees:`,[`bold`]),t?` nombres`:` names`),m(2,t?`Temas`:`Agenda`),h(t?[`Tema 1`,`Tema 2`]:[`Topic 1`,`Topic 2`]),m(2,t?`Acuerdos`:`Decisions`),h(t?[`Acuerdo 1`]:[`Decision 1`]),m(2,t?`Tareas`:`Action items`),_(t?[[`Tarea`,`Responsable`,`Fecha`],[``,``,``],[``,``,``]]:[[`Task`,`Owner`,`Due`],[``,``,``],[``,``,``]])])}}];function b(e){let t=i(e),n=t.sheets[0],o=e=>a(t,e);return{wb:t,s:n,set:(e,t,i,a,s)=>{n.cells.set(r(e,t),{...s?{f:s}:{v:i},...a?{s:o(a)}:{}})},st:o}}var x={bold:!0,fill:`#e8eaed`},S=`"$"#,##0`,C=[{id:`sheet-budget`,kind:`sheet`,name:e=>e?`Presupuesto mensual`:`Monthly budget`,desc:e=>e?`Ingresos, gastos y saldo con totales`:`Income, expenses and balance with totals`,build:e=>{let t=e===`es`,{wb:n,s:r,set:i}=b(t?`Presupuesto`:`Budget`);i(0,0,t?`Concepto`:`Item`,x),i(0,1,t?`Categoría`:`Category`,x),i(0,2,t?`Monto`:`Amount`,{...x,hAlign:`right`});let a=t?[[`Sueldo`,`Ingreso`,15e5],[`Arriendo`,`Gasto`,-45e4],[`Supermercado`,`Gasto`,-25e4],[`Transporte`,`Gasto`,-6e4],[`Servicios`,`Gasto`,-8e4]]:[[`Salary`,`Income`,4e3],[`Rent`,`Expense`,-1500],[`Groceries`,`Expense`,-500],[`Transport`,`Expense`,-150],[`Utilities`,`Expense`,-200]];a.forEach(([e,t,n],r)=>{i(r+1,0,e),i(r+1,1,t),i(r+1,2,n,{numFmt:S})});let s=a.length+1;return i(s+1,1,t?`Ingresos`:`Income`,{bold:!0}),i(s+1,2,null,{bold:!0,numFmt:S},`SUMIF(C2:C${s},">0")`),i(s+2,1,t?`Gastos`:`Expenses`,{bold:!0}),i(s+2,2,null,{bold:!0,numFmt:S},`SUMIF(C2:C${s},"<0")`),i(s+3,1,t?`Saldo`:`Balance`,{bold:!0,fill:`#b7e1cd`}),i(s+3,2,null,{bold:!0,fill:`#b7e1cd`,numFmt:S},`C${s+2}+C${s+3}`),r.colWidths.set(0,180),r.colWidths.set(1,120),r.colWidths.set(2,120),r.freeze={rows:1,cols:0},r.condFormats=[{id:crypto.randomUUID(),ranges:[{r1:1,c1:2,r2:s,c2:2}],type:`single`,cond:{kind:`number`,op:`lt`,a:0},style:{color:`#c5221f`}}],o(n)}},{id:`sheet-tasks`,kind:`sheet`,name:e=>e?`Lista de tareas`:`Task list`,desc:e=>e?`Casillas, estado con desplegable y fechas`:`Checkboxes, status dropdown and dates`,build:e=>{let t=e===`es`,{wb:r,s:i,set:a}=b(t?`Tareas`:`Tasks`);(t?[`Hecho`,`Tarea`,`Responsable`,`Estado`,`Fecha límite`]:[`Done`,`Task`,`Owner`,`Status`,`Due date`]).forEach((e,t)=>a(0,t,e,x));let s=t?[`Pendiente`,`En curso`,`Lista`]:[`To do`,`In progress`,`Done`],c=n(new Date().getFullYear(),new Date().getMonth()+1,new Date().getDate());return(t?[`Definir objetivos`,`Revisar presupuesto`,`Preparar presentación`]:[`Define goals`,`Review budget`,`Prepare deck`]).forEach((t,n)=>{a(n+1,0,!1),a(n+1,1,t),a(n+1,3,s[0]),a(n+1,4,c+7*(n+1),{numFmt:e===`es`?`dd/mm/yyyy`:`m/d/yyyy`})}),i.colWidths.set(1,220),i.colWidths.set(2,130),i.colWidths.set(3,120),i.freeze={rows:1,cols:0},i.validations=[{id:crypto.randomUUID(),ranges:[{r1:1,c1:0,r2:49,c2:0}],rule:{kind:`checkbox`},reject:!1},{id:crypto.randomUUID(),ranges:[{r1:1,c1:3,r2:49,c2:3}],rule:{kind:`list`,items:s,colors:{[s[0]]:`#e8eaed`,[s[1]]:`#fce8b2`,[s[2]]:`#b7e1cd`}},reject:!0},{id:crypto.randomUUID(),ranges:[{r1:1,c1:4,r2:49,c2:4}],rule:{kind:`date`,op:`valid`},reject:!1}],i.condFormats=[{id:crypto.randomUUID(),ranges:[{r1:1,c1:0,r2:49,c2:4}],type:`single`,cond:{kind:`formula`,f:`$A2=TRUE`},style:{color:`#80868b`,strike:!0}}],o(r)}},{id:`sheet-schedule`,kind:`sheet`,name:e=>e?`Horario semanal`:`Weekly schedule`,desc:e=>e?`Horas por días de la semana`:`Hours by day of the week`,build:e=>{let t=e===`es`,{wb:n,s:r,set:i}=b(t?`Horario`:`Schedule`);(t?[`Hora`,`Lunes`,`Martes`,`Miércoles`,`Jueves`,`Viernes`,`Sábado`,`Domingo`]:[`Time`,`Monday`,`Tuesday`,`Wednesday`,`Thursday`,`Friday`,`Saturday`,`Sunday`]).forEach((e,t)=>i(0,t,e,{...x,hAlign:`center`}));for(let e=0;e<14;e++)i(e+1,0,(8+e)/24,{bold:!0,numFmt:`H:mm`,fill:`#f8f9fa`});for(let e=1;e<8;e++)r.colWidths.set(e,120);return r.freeze={rows:1,cols:1},o(n)}}];function w(e,t){let n={v:1,size:{w:1280,h:720},theme:l(e),slides:[]};for(let e of t){let t=s(n,e.layout);for(let n of t.elements){if(n.kind!==`shape`||!n.ph)continue;let t=e.texts[n.ph];t&&(n.text=c(t,e.bullets?.includes(n.ph)?`bullet`:void 0))}e.notes&&(t.notes=e.notes),n.slides.push(t)}return n}var T=[{id:`slides-proposal`,kind:`slides`,name:e=>e?`Propuesta`:`Proposal`,desc:e=>e?`Problema, solución, plan y costo`:`Problem, solution, plan and cost`,build:e=>{let t=e===`es`;return w(`ocean`,[{layout:`title`,texts:{title:t?`Nombre de la propuesta`:`Proposal name`,subtitle:t?`Cliente · Fecha`:`Client · Date`}},{layout:`titleBody`,texts:{title:t?`El problema`:`The problem`,body:t?`Qué duele hoy
A quién afecta
Cuánto cuesta no resolverlo`:`What hurts today
Who it affects
What it costs to ignore it`},bullets:[`body`]},{layout:`titleBody`,texts:{title:t?`Nuestra solución`:`Our solution`,body:t?`Idea principal
Cómo funciona
Por qué nosotros`:`Main idea
How it works
Why us`},bullets:[`body`]},{layout:`twoCol`,texts:{title:`Plan`,body:t?`Fase 1: …
Fase 2: …`:`Phase 1: …
Phase 2: …`,body2:t?`Entregables
Plazos`:`Deliverables
Timeline`},bullets:[`body`,`body2`]},{layout:`titleBody`,texts:{title:t?`Inversión`:`Investment`,body:t?`Costo total
Forma de pago
Qué incluye`:`Total cost
Payment terms
What is included`},bullets:[`body`]},{layout:`section`,texts:{title:t?`¡Gracias!`:`Thank you!`,subtitle:t?`Contacto`:`Contact`}}])}},{id:`slides-report`,kind:`slides`,name:e=>e?`Informe de resultados`:`Results report`,desc:e=>e?`Resumen, cifras clave, logros y próximos pasos`:`Summary, key figures, wins and next steps`,build:e=>{let t=e===`es`;return w(`simple`,[{layout:`title`,texts:{title:t?`Resultados del trimestre`:`Quarterly results`,subtitle:t?`Equipo · Período`:`Team · Period`}},{layout:`titleBody`,texts:{title:t?`Resumen`:`Summary`,body:t?`Lo más importante en tres puntos`:`The key points in three bullets`},bullets:[`body`]},{layout:`twoCol`,texts:{title:t?`Cifras clave`:`Key figures`,body:t?`Ventas: +12 %
Clientes: +30`:`Sales: +12%
Customers: +30`,body2:t?`Costos: −5 %
Satisfacción: 4,6/5`:`Costs: −5%
Satisfaction: 4.6/5`},bullets:[`body`,`body2`]},{layout:`titleBody`,texts:{title:t?`Logros`:`Wins`,body:t?`Logro 1
Logro 2`:`Win 1
Win 2`},bullets:[`body`]},{layout:`titleBody`,texts:{title:t?`Próximos pasos`:`Next steps`,body:t?`Paso 1
Paso 2`:`Step 1
Step 2`},bullets:[`body`]}])}},{id:`slides-pitch`,kind:`slides`,name:e=>e?`Pitch`:`Pitch deck`,desc:e=>e?`Para presentar una idea o un emprendimiento`:`To present an idea or a startup`,build:e=>{let t=e===`es`;return w(`dark`,[{layout:`title`,texts:{title:t?`Nombre del proyecto`:`Project name`,subtitle:t?`Una frase que lo explica`:`One sentence that explains it`}},{layout:`titleBody`,texts:{title:t?`Problema`:`Problem`,body:t?`El problema en una frase`:`The problem in one sentence`}},{layout:`titleBody`,texts:{title:t?`Solución`:`Solution`,body:t?`Cómo lo resolvemos`:`How we solve it`}},{layout:`titleBody`,texts:{title:t?`Mercado`:`Market`,body:t?`Tamaño
Clientes objetivo
Competencia`:`Size
Target customers
Competition`},bullets:[`body`]},{layout:`titleBody`,texts:{title:t?`Modelo de negocio`:`Business model`,body:t?`Cómo ganamos dinero`:`How we make money`}},{layout:`titleBody`,texts:{title:t?`Equipo`:`Team`,body:t?`Quiénes somos`:`Who we are`}},{layout:`section`,texts:{title:t?`Lo que buscamos`:`The ask`,subtitle:t?`Inversión · Alianzas`:`Investment · Partners`}}])}}],E=[{id:`md-readme`,kind:`md`,name:()=>`README`,desc:e=>e?`Presentación de un proyecto: qué es, cómo instalarlo y usarlo.`:`Project introduction: what it is, how to install and use it.`,build:e=>u(e===`es`?`# Nombre del proyecto

Una frase que explique qué hace y para quién es.

## Funciones

- Primera función
- Segunda función
- Tercera función

## Instalación

\`\`\`bash
npm install nombre-del-proyecto
\`\`\`

## Uso

\`\`\`js
import { ejemplo } from 'nombre-del-proyecto';

ejemplo();
\`\`\`

## Configuración

| Opción | Valor por defecto | Descripción |
| ------ | ----------------- | ----------- |
| \`modo\` | \`normal\` | Cómo se comporta |
| \`idioma\` | \`es\` | Idioma de los mensajes |

## Contribuir

1. Haz un fork del repositorio.
2. Crea una rama para tu cambio.
3. Abre una solicitud de cambios.

## Licencia

MIT
`:`# Project name

One sentence that says what it does and who it is for.

## Features

- First feature
- Second feature
- Third feature

## Installation

\`\`\`bash
npm install project-name
\`\`\`

## Usage

\`\`\`js
import { example } from 'project-name';

example();
\`\`\`

## Configuration

| Option | Default | Description |
| ------ | ------- | ----------- |
| \`mode\` | \`normal\` | How it behaves |
| \`lang\` | \`en\` | Language of the messages |

## Contributing

1. Fork the repository.
2. Create a branch for your change.
3. Open a pull request.

## License

MIT
`)},{id:`md-notes`,kind:`md`,name:e=>e?`Notas de reunión`:`Meeting notes`,desc:e=>e?`Asistentes, temas, decisiones y tareas con casillas.`:`Attendees, topics, decisions and tasks with checkboxes.`,build:e=>u(e===`es`?`# Reunión: tema\n\n**Fecha:** ${D(e)}  \n**Asistentes:** Ana, Luis, Marta\n\n## Temas\n\n1. Estado del proyecto\n2. Próximos pasos\n3. Varios\n\n## Notas\n\n- \n\n## Decisiones\n\n- \n\n## Tareas\n\n- [ ] Tarea — responsable — fecha\n- [ ] Tarea — responsable — fecha\n`:`# Meeting: topic\n\n**Date:** ${D(e)}  \n**Attendees:** Ann, Luke, Mary\n\n## Topics\n\n1. Project status\n2. Next steps\n3. Other\n\n## Notes\n\n- \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] Task — owner — date\n- [ ] Task — owner — date\n`)},{id:`md-journal`,kind:`md`,name:e=>e?`Diario y tareas`:`Journal and to-dos`,desc:e=>e?`Una página por día: prioridades, tareas y notas.`:`One page per day: priorities, to-dos and notes.`,build:e=>u(e===`es`?`# ${D(e)}\n\n## Prioridades\n\n1. \n2. \n3. \n\n## Tareas\n\n- [ ] \n- [ ] \n- [x] Ejemplo de tarea hecha\n\n## Notas\n\n> Una idea o cita para recordar.\n\n---\n\n## Mañana\n\n- \n`:`# ${D(e)}\n\n## Priorities\n\n1. \n2. \n3. \n\n## To-dos\n\n- [ ] \n- [ ] \n- [x] Example of a finished task\n\n## Notes\n\n> An idea or a quote to remember.\n\n---\n\n## Tomorrow\n\n- \n`)}],D=e=>new Date().toLocaleDateString(e===`es`?`es`:`en`,{day:`numeric`,month:`long`,year:`numeric`}),O=[...y,...C,...T,...E],k=e=>O.filter(t=>t.kind===e);export{d as n,k as t};