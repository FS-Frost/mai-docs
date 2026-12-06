var e={A4:[210,297],Letter:[215.9,279.4],Legal:[215.9,355.6]},t=e=>({size:e===`es`?`A4`:`Letter`,orientation:`portrait`,margins:{top:25.4,right:25.4,bottom:25.4,left:25.4}}),n=()=>({type:`doc`,content:[{type:`paragraph`}]}),r=(e,r=n())=>({v:1,page:t(e),doc:r});function i(t){let[n,r]=e[t.size];return t.orientation===`portrait`?{w:n,h:r}:{w:r,h:n}}function a(e,t=`

`){if(e.type===`text`)return e.text??``;if(e.type===`hardBreak`)return`
`;let n=(e.content??[]).map(e=>a(e,t));return e.type===`tableRow`?n.join(`	`):n.join([`doc`,`bulletList`,`orderedList`,`taskList`,`blockquote`,`table`,`tableRow`,`listItem`,`taskItem`,`tableCell`,`tableHeader`].includes(e.type??``)?e.type===`doc`?t:`
`:``)}export{a as i,r as n,i as r,e as t};