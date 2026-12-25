/** Bản rút gọn của /object_info, đủ cho các node mà workflow dùng. Có cả hai kiểu combo cũ và mới của ComfyUI. */
export function objectInfo(): Record<string, any> {
  const node = (required: Record<string, unknown[]>, optional: Record<string, unknown[]> = {}) => ({ input: { required, optional } })
  return {
    UNETLoader: node({ unet_name: [['flux-2-klein-4b-fp8.safetensors']], weight_dtype: [['default', 'fp8_e4m3fn']] }),
    CLIPLoader: node({ clip_name: [['qwen_3_4b.safetensors']], type: [['flux2', 'sd3']] }, { device: [['default', 'cpu']] }),
    VAELoader: node({ vae_name: [['flux2-vae.safetensors']] }),
    CLIPTextEncode: node({ text: ['STRING'], clip: ['CLIP'] }),
    ConditioningZeroOut: node({ conditioning: ['CONDITIONING'] }),
    LoadImage: node({ image: [['co-san.png']] }),
    VAEEncode: node({ pixels: ['IMAGE'], vae: ['VAE'] }),
    ReferenceLatent: node({ conditioning: ['CONDITIONING'] }, { latent: ['LATENT'] }),
    EmptyFlux2LatentImage: node({ width: ['INT'], height: ['INT'], batch_size: ['INT'] }),
    Flux2Scheduler: node({ steps: ['INT'], width: ['INT'], height: ['INT'] }),
    KSamplerSelect: node({ sampler_name: ['COMBO', { options: ['euler', 'heun'] }] }),
    RandomNoise: node({ noise_seed: ['INT'] }),
    CFGGuider: node({ model: ['MODEL'], positive: ['CONDITIONING'], negative: ['CONDITIONING'], cfg: ['FLOAT'] }),
    SamplerCustomAdvanced: node({ noise: ['NOISE'], guider: ['GUIDER'], sampler: ['SAMPLER'], sigmas: ['SIGMAS'], latent_image: ['LATENT'] }),
    VAEDecode: node({ samples: ['LATENT'], vae: ['VAE'] }),
    SaveImage: node({ images: ['IMAGE'], filename_prefix: ['STRING'] }),
  }
}
