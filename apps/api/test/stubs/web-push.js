// web-push 4 is ESM-only and Jest cannot load it. Specs that boot AppModule use the fake push
// provider, so the real module is never called; this stub only lets the import resolve.
module.exports = {
  sendNotification: () => Promise.reject(new Error('web-push is stubbed in tests')),
};
