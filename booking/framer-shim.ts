/**
 * Stand-in for the "framer" package, so RegenQuoteForm.tsx (written for Framer) can also run
 * inside the Regen Light CRM. Only what the form imports is provided.
 */
export const ControlType: Record<string, string> = new Proxy(
    {},
    { get: (_target, key) => String(key) }
)

export const RenderTarget = {
    canvas: "CANVAS",
    preview: "PREVIEW",
    export: "EXPORT",
    thumbnail: "THUMBNAIL",
    current: () => "PREVIEW",
}

export function addPropertyControls(component: any, controls: any) {
    component.propertyControls = controls
}
