// Only the EXT_meshopt_compression buffer-view path may initialize WASM.
let pending;
function loadDecoder() {
  return pending ??= import('three/addons/libs/meshopt_decoder.module.js')
    .then(async ({MeshoptDecoder}) => {
      if (!MeshoptDecoder.supported || !MeshoptDecoder.decodeGltfBufferAsync) {
        throw new Error('Meshopt decoder unavailable');
      }
      await MeshoptDecoder.ready;
      return MeshoptDecoder;
    }).catch(error => {
      pending = undefined;
      throw error;
    });
}

export const meshoptDecoder = Object.freeze({
  get supported() {
    return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function' && typeof WebAssembly.validate === 'function';
  },
  async decodeGltfBufferAsync(count, stride, source, mode, filter) {
    const decoder = await loadDecoder();
    return decoder.decodeGltfBufferAsync(count, stride, source, mode, filter);
  },
});
