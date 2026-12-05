import bpy, bmesh, sys
a = sys.argv[sys.argv.index('--') + 1:]
src, dst = a[0], a[1]
xf = float(a[2]) if len(a) > 2 else 0.8
mx = int(a[3]) if len(a) > 3 else 150
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=src)
dropped = []
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bm = bmesh.new(); bm.from_mesh(o.data)
    M = o.matrix_world
    xs = [(M @ v.co).x for v in bm.verts]; cx, hw = (max(xs) + min(xs)) / 2, (max(xs) - min(xs)) / 2
    seen = set(); kill = []
    for f in bm.faces:
        if f in seen: continue
        st = [f]; comp = []
        while st:
            g = st.pop()
            if g in seen: continue
            seen.add(g); comp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: st.append(h)
        X = [abs((M @ v.co).x - cx) / hw for g in comp for v in g.verts]
        if len(comp) <= mx and min(X) > xf: kill += comp; dropped.append(len(comp))
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(o.data); bm.free(); o.select_set(True)
bpy.ops.export_scene.fbx(filepath=dst, use_selection=True, axis_forward='-Z', axis_up='Y')
print('DROP_CUFF_PIECES', dropped)
