const axios = require('axios');
const FormData = require('form-data');
const { ml } = require('../config/env');

const api = axios.create({
  baseURL: ml.url,
  headers: { 'X-API-Key': ml.key },
  // Axios otherwise caps uploads at 10 MB; redirects would buffer the whole body.
  maxBodyLength: Infinity,
  maxRedirects: 0,
});

class MlError extends Error {
  constructor(message, { permanent = false, status } = {}) {
    super(message);
    this.permanent = permanent;
    this.status = status;
  }
}

async function call(request) {
  try {
    return (await api.request(request)).data;
  } catch (error) {
    const status = error.response?.status;
    if (status === 401) console.error('The ML service rejected ML_API_KEY; both services need the same value');
    const { message } = error.response?.data || {};
    if (status === 422) throw new MlError(message || 'This content cannot be processed', { permanent: true, status });
    if (status === 503 && message) throw new MlError(message, { status });
    throw new MlError('The processing service is unavailable', { status });
  }
}

const path = (content) => `/content/${content.user}/${content._id}`;

exports.MlError = MlError;

exports.ingest = (content, { file, signal, language }) => {
  const form = new FormData();
  form.append('user_id', String(content.user));
  form.append('content_id', String(content._id));
  form.append('generation', String(content.generation));
  if (language) form.append('language', language);
  if (file) form.append('file', file, { filename: content.source, knownLength: content.size });
  else form.append('url', content.source);
  return call({
    method: 'post', url: '/ingest', data: form, headers: form.getHeaders(), signal, timeout: ml.ingestTimeoutMs,
  });
};

exports.purge = (content, { signal } = {}) => call({
  method: 'delete',
  url: path(content),
  params: { generation: content.generation },
  signal,
  // A purge waits for a running attempt on the same item to stop.
  timeout: ml.ingestTimeoutMs,
});

exports.openOriginal = (content) => call({
  method: 'get', url: `${path(content)}/file`, responseType: 'stream', timeout: 60000,
});

exports.summarize = (content, { language, focus }) => call({
  method: 'post', url: `${path(content)}/summary`, data: { language, focus }, timeout: 90000,
});

exports.preview = (url) => call({ method: 'post', url: '/preview', data: { url }, timeout: 25000 });

exports.text = (content) => call({ method: 'get', url: `${path(content)}/text`, timeout: 60000 });

exports.query = ({ userId, query, excludeContentIds = [], contentId, language, history, general }) => call({
  method: 'post',
  url: '/query',
  data: {
    user_id: String(userId), query, language, history, general,
    exclude_content_ids: excludeContentIds.map(String), ...(contentId && { content_id: String(contentId) }),
  },
  timeout: 90000,
});

exports.health = () => call({ method: 'get', url: '/health', timeout: 5000 });
exports.stage = (content) => call({ method: 'get', url: `${path(content)}/stage`, timeout: 1500 });

exports.cover = (content) => call({
  method: 'get', url: `${path(content)}/cover`, params: { extension: content.fileType }, responseType: 'arraybuffer', timeout: 30000,
});
