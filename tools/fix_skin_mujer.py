# Arregla la textura de piel de un ciclista cuyo equipaje se pintó con alturas del hombre (build_rider.py usa alturas
# absolutas: en la mujer, más baja, la cabeza quedó pintada de maillot). En la app la equipación la pinta kit.js con
# models/kit_mask.png, así que basta con que la textura base tenga piel donde la máscara dice «piel» (región 0).
# Los píxeles de piel que salieron pintados (y toda la isla de la cabeza, para que no haya costuras) se rellenan con
# la piel del ciclista hombre ajustada al tono de la mujer.
#
# Uso:  python fix_skin_mujer.py -- mujer.glb hombre.glb kit_mask.png salida.glb
import bpy, sys, numpy as np
from PIL import Image, ImageFilter

SRC, DONOR, MASK, DST = sys.argv[sys.argv.index('--') + 1:][:4]

def skin_pixels(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    im = bpy.data.images['rider_skin_kit']
    S = im.size[0]
    return im, np.array(im.pixels[:], dtype=np.float32).reshape(S, S, 4)[::-1]  # de arriba abajo, como el PNG

_, M = skin_pixels(DONOR)
im, F = skin_pixels(SRC)
S = F.shape[0]
mask = np.array(Image.open(MASK).convert('RGB').resize((S, S), Image.NEAREST))[..., 0] // 16

def skinlike(T):
    R, G, B = T[..., 0], T[..., 1], T[..., 2]
    return (R > G) & (G > B) & (R - B > 0.08) & (R > 0.3)

s = mask == 0
ok = s & skinlike(F) & skinlike(M)
bad = s & ~skinlike(F)
bad = (np.array(Image.fromarray((bad * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0) & s
yy, xx = np.mgrid[0:S, 0:S]
bad |= s & (xx > 0.625 * S) & (yy > 0.146 * S) & (yy < 0.81 * S)        # isla de la cabeza entera
mu_f, sd_f = F[ok, :3].mean(0), F[ok, :3].std(0)
mu_m, sd_m = M[ok, :3].mean(0), M[ok, :3].std(0)
D = np.clip((M[..., :3] - mu_m) / sd_m * sd_f + mu_f, 0, 1)
F[bad, :3] = D[bad]
print('FIXED pixels', int(bad.sum()))
im.pixels[:] = F[::-1].ravel()
im.update()
im.pack()
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_image_format='AUTO', export_apply=False, export_yup=True,
                          export_def_bones=False, export_optimize_animation_size=False)
print('DONE', DST)
