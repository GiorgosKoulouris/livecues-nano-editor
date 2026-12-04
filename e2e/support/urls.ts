import { resolveBasePath } from '../../config/basePath.ts';

export const GALLERY_PORT = 5174;

/** The component gallery lives on a dev server: a build does not contain it. */
export const GALLERY_SERVER = `http://localhost:${GALLERY_PORT}${resolveBasePath(process.env.BASE_PATH, false)}`;
