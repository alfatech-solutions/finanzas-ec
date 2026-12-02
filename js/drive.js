// Conexión con Google Drive (solo lectura). El token vive en memoria y nunca se guarda.
// Requiere un OAuth Client ID tipo "Aplicación web" creado por el usuario en Google Cloud Console.
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const API = 'https://www.googleapis.com/drive/v3';
let token = null, expira = 0, tokenClient = null;

function cargarGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar Google (¿sin internet?)'));
    document.head.appendChild(s);
  });
}

export const conectado = () => token && Date.now() < expira;

export async function conectar(clientId) {
  if (!clientId) throw new Error('Configura primero tu Google Client ID en Ajustes');
  await cargarGIS();
  return new Promise((res, rej) => {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (r) => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        token = r.access_token; expira = Date.now() + (r.expires_in - 60) * 1000; res(true);
      },
      error_callback: (e) => rej(new Error(e.message || 'Autorización cancelada')),
    });
    tokenClient.requestAccessToken({ prompt: conectado() ? '' : 'consent' });
  });
}

export function desconectar() {
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; expira = 0;
}

async function api(path, params = {}, raw = false) {
  if (!conectado()) throw new Error('Sesión de Drive expirada: vuelve a conectar');
  const url = new URL(API + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Drive respondió ${r.status}`);
  return raw ? r.arrayBuffer() : r.json();
}

export async function buscarCarpetas(nombre = '') {
  const q = `mimeType='application/vnd.google-apps.folder' and trashed=false` + (nombre ? ` and name contains '${nombre.replace(/'/g, "\\'")}'` : '');
  const r = await api('/files', { q, fields: 'files(id,name,modifiedTime)', pageSize: 50, orderBy: 'modifiedTime desc' });
  return r.files;
}

// Lista XML/PDF/CSV de la carpeta y sus subcarpetas (p. ej. /Facturas, /Tarjetas, /Ahorros)
export async function listarDocumentos(folderId, profundidad = 2) {
  const out = [];
  async function walk(id, ruta, nivel) {
    let pageToken = '';
    do {
      const r = await api('/files', {
        q: `'${id}' in parents and trashed=false`, pageSize: 200,
        fields: 'nextPageToken, files(id,name,mimeType,modifiedTime,size)', ...(pageToken ? { pageToken } : {}),
      });
      for (const f of r.files) {
        if (f.mimeType === 'application/vnd.google-apps.folder') { if (nivel < profundidad) await walk(f.id, `${ruta}${f.name}/`, nivel + 1); }
        else if (/\.(xml|pdf|csv|txt)$/i.test(f.name)) out.push({ ...f, ruta });
      }
      pageToken = r.nextPageToken || '';
    } while (pageToken);
  }
  await walk(folderId, '', 0);
  return out;
}

export const descargar = (fileId) => api(`/files/${fileId}`, { alt: 'media' }, true);
