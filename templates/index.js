// Template registry. To add a template: put it in templates/<id>/ (see docs/TEMPLATE_SPEC.json) and import it here.
import sludge from "./sludge/template.js";
export const TEMPLATES = [sludge];
export const baseOf = (t) => `./templates/${t.id}/`;
