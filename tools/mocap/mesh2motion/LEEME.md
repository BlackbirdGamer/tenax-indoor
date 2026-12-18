# Movimientos de Mesh2Motion (CC0 1.0, dominio público)

Origen: https://github.com/Mesh2Motion/mesh2motion-assets (licencia CC0 1.0 Universal).
`clips.npz` guarda, para cada animación, las matrices de los 22 huesos del esqueleto de Mesh2Motion (mismos nombres
que nuestro ciclista MPFB) en cada fotograma. Lo genera `tools/crowd_clips.py` y lo usa `tools/build_crowd.py`.

| nombre | archivo de Mesh2Motion | tipo |
|---|---|---|
| cheer2 | motion-capture/animations/human/animation-human-cheer-two-arms.blend | captura real |
| cheer1 | motion-capture/animations/human/animation-human-cheer-one-arms.blend | captura real |
| give | motion-capture/animations/human/animation-human-help-one-arm.blend | captura real |
| clap | rigs/human/emotes/animation-human-clapping.blend | animada a mano |
| wave | rigs/human/emotes/animation-human-greeting.blend | animada a mano |
| idle, idle2, arms | rigs/human/idles/animation-human-idle-a / idle-subtle / idle-foldarms | animadas a mano |
| walk | rigs/human/locomotion/animation-human-walk-relaxed.blend | animada a mano |
