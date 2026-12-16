// Template registry. To add a template: put it in templates/<id>/ (see docs/TEMPLATE_SPEC.json) and import it here.
import sludge from "./sludge/template.js";
import ceiling from "./ceiling-stain/template.js";
import toilet from "./toilet-refill/template.js";
import winter from "./winter-away/template.js";
export const TEMPLATES = [sludge, ceiling, toilet, winter];
export const baseOf = (t) => `./templates/${t.id}/`;
