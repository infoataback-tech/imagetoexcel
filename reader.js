// خواندن دست‌خط بیرون از claude.ai با کلید API خود کاربر. همان شکل قابلیت sample را دارد.
const apiReader = apiKey => {
  const text = { type: 'string' }, rowKeys = ['code', 'name', 'total', 'count', 'monthly', 'date', 'job'];
  const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
  const SCHEMA = obj({
    org: text, year: text, month: text,
    rows: { type: 'array', items: obj({ ...Object.fromEntries(rowKeys.map(k => [k, text])), unsure: { type: 'array', items: { type: 'string', enum: rowKeys } } }) },
  });
  const b64 = async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer()); let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  };
  return {
    limits: async () => ({ images: { maxCount: 4 } }),
    async json(prompt, { images, signal }) {
      const A = AnthropicSDK.default;
      // کلید را خود بازدیدکننده وارد می‌کند و فقط در حافظه همین صفحه می‌ماند، پس کلید مشترکی لو نمی‌رود
      const client = new A({ apiKey, dangerouslyAllowBrowser: true });
      const pics = await Promise.all(images.map(async b => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(b) } })));
      let msg;
      try {
        msg = await client.beta.messages.stream({
          model: 'claude-opus-5-6', max_tokens: 64000,
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
          output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
          messages: [{ role: 'user', content: [...pics, { type: 'text', text: prompt }] }],
        }, { signal }).finalMessage();
      } catch (e) {
        console.error(e);
        throw { code: e instanceof A.APIUserAbortError ? 'cancelled'
          : e instanceof A.AuthenticationError ? 'bad_key'
          : e instanceof A.PermissionDeniedError ? 'no_access'
          : e instanceof A.RateLimitError ? 'rate_limited'
          : e instanceof A.BadRequestError ? 'bad_request'
          : e instanceof A.APIConnectionError ? 'offline' : 'upstream_error' };
      }
      if (msg.stop_reason === 'refusal') throw { code: 'refused' };
      if (msg.stop_reason !== 'end_turn') throw { code: 'invalid_json' };
      try { return JSON.parse(msg.content.filter(b => b.type === 'text').map(b => b.text).join('')); }
      catch { throw { code: 'invalid_json' }; }
    },
  };
};
