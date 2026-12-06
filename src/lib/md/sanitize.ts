// Raw HTML inside Markdown is shown, but sanitized (like GitHub): DOMPurify removes scripts, event handlers,
// <style>, forms and javascript: URLs. Images may use blob: (app images in the preview) and data: URLs.
import DOMPurify from 'dompurify';

let ready = false;
function setup() {
	if (ready) return;
	ready = true;
	// Links that open outside the app never get access to it.
	DOMPurify.addHook('afterSanitizeAttributes', (node) => {
		if (node.tagName === 'A' && node.getAttribute('target') === '_blank') node.setAttribute('rel', 'noopener noreferrer');
	});
}

export function sanitizeHtml(html: string): string {
	setup();
	return DOMPurify.sanitize(html, {
		ADD_ATTR: ['target'],
		FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'],
		ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|blob):|#|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i
	});
}
