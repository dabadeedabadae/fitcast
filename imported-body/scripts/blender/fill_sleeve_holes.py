import bpy, sys, bmesh
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=a[0])
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    bm = bmesh.new(); bm.from_mesh(o.data); mw = o.matrix_world
    before = len(bm.faces)
    edges = [e for e in bm.edges if e.is_boundary and abs((mw @ ((e.verts[0].co + e.verts[1].co) / 2)).x) > 0.15]
    r = bmesh.ops.holes_fill(bm, edges=edges, sides=12)
    bmesh.ops.triangulate(bm, faces=r['faces'])
    left = [e for e in bm.edges if e.is_boundary and abs((mw @ ((e.verts[0].co + e.verts[1].co) / 2)).x) > 0.15]
    added = list(r['faces'])
    if left:
        vs = {v for e in left for v in e.verts}
        rim = [e for e in bm.edges if all(v in vs for v in e.verts) and (e.is_boundary or len(e.link_faces) > 2)]
        nb = {v: [e.other_vert(v) for e in rim if v in e.verts] for v in vs}
        if all(len(n) == 2 for n in nb.values()):
            start = next(iter(vs)); loop = [start]; prev = None; cur = start
            while True:
                nxt = nb[cur][0] if nb[cur][0] is not prev else nb[cur][1]
                if nxt is start: break
                loop.append(nxt); prev, cur = cur, nxt
            if len(loop) == len(vs):
                f = bm.faces.new(loop); tri = bmesh.ops.triangulate(bm, faces=[f])['faces']; print('RIMFACE', len(loop))
                added.extend(tri)
        else: print('RIM not a simple loop', {len(n) for n in nb.values()})
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in added:
        if not f.is_valid: continue
        c = f.calc_center_median(); ring = [v.co for v in bm.verts if abs(v.co.x - c.x) < 0.02]
        m = sum(ring, c * 0) / len(ring)
        out = c - m; out.x = 0
        if f.normal.dot(out) < 0: f.normal_flip()
    print('ADDED', len(added))
    print('FILLED', len(r['faces']), 'faces', before, '->', len(bm.faces), 'boundary left', sum(e.is_boundary for e in bm.edges))
    bm.to_mesh(o.data); bm.free()
for o in bpy.context.scene.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.fbx(filepath=a[1], use_selection=True, axis_forward='-Z', axis_up='Y')
