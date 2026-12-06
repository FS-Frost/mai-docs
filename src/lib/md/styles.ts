// Look of rendered Markdown, shared by the preview and the HTML / print exports (GitHub-like). Colors come from
// --md-* variables with light fallbacks: the exported page uses the fallbacks, the app preview maps them to the theme
// tokens (app.css .md-preview).
export const MD_CSS = `
.md-body{color:var(--md-fg,#1f2328);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;word-wrap:break-word}
.md-body>*:first-child{margin-top:0}
.md-body h1,.md-body h2,.md-body h3,.md-body h4,.md-body h5,.md-body h6{margin:1.5em 0 .6em;font-weight:600;line-height:1.25}
.md-body h1{font-size:2em;padding-bottom:.3em;border-bottom:1px solid var(--md-line,#d1d9e0)}
.md-body h2{font-size:1.5em;padding-bottom:.3em;border-bottom:1px solid var(--md-line,#d1d9e0)}
.md-body h3{font-size:1.25em}.md-body h4{font-size:1em}.md-body h5{font-size:.875em}.md-body h6{font-size:.85em;color:var(--md-muted,#59636e)}
.md-body p,.md-body ul,.md-body ol,.md-body blockquote,.md-body table,.md-body pre,.md-body details{margin:0 0 1em}
.md-body ul,.md-body ol{padding-left:2em}
.md-body ul{list-style:disc}.md-body ol{list-style:decimal}
.md-body ul ul{list-style:circle}.md-body ul ul ul{list-style:square}
.md-body ol ol{list-style:lower-alpha}
.md-body li+li{margin-top:.25em}
.md-body ul.task-list{list-style:none;padding-left:.5em}
.md-body .task-item .task-check{margin:0 .4em .2em 0;vertical-align:middle}
.md-body a{color:var(--md-link,#0969da);text-decoration:underline;text-underline-offset:2px}
.md-body blockquote{padding:0 1em;color:var(--md-muted,#59636e);border-left:.25em solid var(--md-line,#d1d9e0)}
.md-body hr{height:.25em;margin:1.5em 0;border:0;background:var(--md-line,#d1d9e0)}
.md-body img{display:inline;max-width:100%;height:auto;vertical-align:middle}
.md-body table{border-collapse:collapse;display:block;width:max-content;max-width:100%;overflow:auto}
.md-body th,.md-body td{padding:6px 13px;border:1px solid var(--md-line,#d1d9e0)}
.md-body th{font-weight:600;background:var(--md-code-bg,#f6f8fa)}
.md-body code{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",Menlo,monospace;font-size:85%;padding:.2em .4em;border-radius:6px;background:var(--md-code-bg,#eff1f3)}
.md-body pre{padding:14px 16px;overflow:auto;border-radius:6px;background:var(--md-code-bg,#f6f8fa);line-height:1.45}
.md-body pre code{padding:0;background:none;font-size:85%;white-space:pre}
.md-body details summary{cursor:pointer}
.md-body kbd{font:11px ui-monospace,monospace;padding:2px 5px;border:1px solid var(--md-line,#d1d9e0);border-bottom-width:2px;border-radius:6px}
.md-body .hljs-comment,.md-body .hljs-quote{color:var(--md-hl-comment,#59636e);font-style:italic}
.md-body .hljs-keyword,.md-body .hljs-selector-tag,.md-body .hljs-built_in,.md-body .hljs-type{color:var(--md-hl-keyword,#cf222e)}
.md-body .hljs-string,.md-body .hljs-attr,.md-body .hljs-regexp,.md-body .hljs-addition{color:var(--md-hl-string,#0a3069)}
.md-body .hljs-number,.md-body .hljs-literal,.md-body .hljs-variable,.md-body .hljs-template-variable{color:var(--md-hl-number,#0550ae)}
.md-body .hljs-title,.md-body .hljs-section,.md-body .hljs-function .hljs-title{color:var(--md-hl-title,#8250df)}
.md-body .hljs-meta,.md-body .hljs-symbol,.md-body .hljs-name,.md-body .hljs-tag{color:var(--md-hl-meta,#116329)}
.md-body .hljs-deletion{color:var(--md-hl-keyword,#82071e)}
.md-body .hljs-emphasis{font-style:italic}.md-body .hljs-strong{font-weight:600}
`;
