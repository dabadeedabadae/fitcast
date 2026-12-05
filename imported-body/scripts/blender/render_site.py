import bpy, sys, json, math
a = sys.argv[sys.argv.index('--') + 1:]
d = json.load(open(a[0], encoding='utf-8'))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
COL = {'top': (0.55, 0.62, 0.78), 'inner': (0.95, 0.15, 0.15), 'bottom': (0.30, 0.33, 0.40), 'head': (0.86, 0.76, 0.68),
       'arm_left': (0.86, 0.76, 0.68), 'arm_right': (0.86, 0.76, 0.68), 'shoe_left': (0.18, 0.18, 0.2), 'shoe_right': (0.18, 0.18, 0.2)}
b = d['base']; idx = d['index']
verts = [(b[i], -b[i + 2], b[i + 1]) for i in range(0, len(b), 3)]
faces = [tuple(idx[i:i + 3]) for i in range(0, len(idx), 3)]
kind = ['top'] * len(verts)
for p in d.get('partsIndex', []):
    for v in p['vertices']: kind[v] = p['kind']
me = bpy.data.meshes.new('fig'); me.from_pydata(verts, [], faces); me.update()
mats = {}
for k, c in COL.items():
    m = bpy.data.materials.new(k); m.diffuse_color = (*c, 1); m.use_backface_culling = False; mats[k] = len(me.materials); me.materials.append(m)
for f in me.polygons:
    ks = [kind[v] for v in f.vertices]; f.material_index = mats.get(max(set(ks), key=ks.count), 0); f.use_smooth = False
o = bpy.data.objects.new('fig', me); sc.collection.objects.link(o)
H = max(v[2] for v in verts); xs = [v[0] for v in verts]; W = max(xs) - min(xs); cx = (max(xs) + min(xs)) / 2
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = W * 1.04
z0, z1 = H * 0.42, H * 1.01
cam.location = (cx, -10, (z0 + z1) / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_backface_culling = False
sh.show_cavity = True; sh.cavity_type = 'WORLD'; sc.display.render_aa = '16'
sc.render.resolution_x = 1100; sc.render.resolution_y = int(1100 * (z1 - z0) / (W * 1.04))
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.96, 0.96, 0.97); sc.view_settings.view_transform = 'Standard'
for i, rot in enumerate([0, -40, -90, 180]):
    o.rotation_euler = (0, 0, math.radians(rot))
    sc.render.filepath = f'{a[1]}-{i}.png'; bpy.ops.render.render(write_still=True)
