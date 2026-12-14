"""Run inside the Unreal Editor 5.6 Python plugin, before playing or cooking."""
import json
from pathlib import Path
import unreal as ue

project = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir()))
source = project / "SourceArt"
marker = project / "Saved" / "Materials-v1.ready"
marker.parent.mkdir(parents=True, exist_ok=True)
marker.unlink(missing_ok=True)
root = "/Game/Aether"
assets = ue.EditorAssetLibrary
edit = ue.MaterialEditingLibrary
tools = ue.AssetToolsHelpers.get_asset_tools()
assets.make_directory(root)
assets.make_directory(root + "/Textures")
manifest = json.loads((source / "materials.json").read_text(encoding="utf8"))
cache = {}

def texture(filename, normal):
    if filename in cache:
        return cache[filename]
    folder = root + "/Textures"
    path = folder + "/" + Path(filename).stem
    if not assets.does_asset_exist(path):
        task = ue.AssetImportTask()
        task.set_editor_property("filename", str(source / filename))
        task.set_editor_property("automated", True)
        task.set_editor_property("destination_path", folder)
        task.set_editor_property("save", True)
        tools.import_asset_tasks([task])
        paths = task.get_editor_property("imported_object_paths")
        if paths:
            path = paths[0]
    tex = assets.load_asset(path)
    if not tex:
        raise RuntimeError("Cannot import " + filename)
    if normal:
        tex.set_editor_property("compression_settings", ue.TextureCompressionSettings.TC_NORMALMAP)
        tex.set_editor_property("flip_green_channel", True)
    else:
        tex.set_editor_property("compression_settings", ue.TextureCompressionSettings.TC_DEFAULT)
    tex.set_editor_property("srgb", not normal)
    if not assets.save_loaded_asset(tex, False):
        raise RuntimeError("Cannot save texture " + filename)
    cache[filename] = tex
    return tex

def build(spec):
    name = "M_" + str(spec["id"])
    path = root + "/" + name
    if assets.does_asset_exist(path):
        mat = assets.load_asset(path)
        edit.delete_all_material_expressions(mat)
    else:
        mat = tools.create_asset(name, root, ue.Material, ue.MaterialFactoryNew())
    if not mat:
        raise RuntimeError("Cannot create " + path)
    mat.set_editor_property("two_sided", True)
    mat.set_editor_property("blend_mode", ue.BlendMode.BLEND_MASKED if spec["masked"] else ue.BlendMode.BLEND_OPAQUE)

    def expr(cls, x, y):
        return edit.create_material_expression(mat, cls, x, y)

    def scalar(key, default, y):
        node = expr(ue.MaterialExpressionScalarParameter, -500, y)
        node.set_editor_property("parameter_name", key)
        node.set_editor_property("default_value", default)
        return node

    def sampler(filename, normal, y):
        node = expr(ue.MaterialExpressionTextureSample, -1000, y)
        node.set_editor_property("texture", texture(filename, normal))
        node.set_editor_property("sampler_type", ue.MaterialSamplerType.SAMPLERTYPE_NORMAL if normal else ue.MaterialSamplerType.SAMPLERTYPE_COLOR)
        return node

    def multiply(a, b, x, y):
        node = expr(ue.MaterialExpressionMultiply, x, y)
        if not edit.connect_material_expressions(a, "", node, "A") or not edit.connect_material_expressions(b, "", node, "B"):
            raise RuntimeError("Cannot wire " + path)
        return node

    def output(node, prop, pin=""):
        if not edit.connect_material_property(node, pin, prop):
            raise RuntimeError("Cannot wire output on " + path)

    color = expr(ue.MaterialExpressionVectorParameter, -1000, -400)
    color.set_editor_property("parameter_name", "Color")
    color.set_editor_property("default_value", ue.LinearColor(1, 1, 1, 1))
    if spec["base"]:
        albedo = sampler(spec["base"], False, -180)
        color = multiply(color, albedo, -640, -240)
        if spec["masked"]:
            output(albedo, ue.MaterialProperty.MP_OPACITY_MASK, "A")
    if spec["normal"]:
        output(sampler(spec["normal"], True, 490), ue.MaterialProperty.MP_NORMAL)
    output(color, ue.MaterialProperty.MP_BASE_COLOR)
    output(scalar("Roughness", .75, 100), ue.MaterialProperty.MP_ROUGHNESS)
    output(scalar("Metal", 0., 260), ue.MaterialProperty.MP_METALLIC)
    output(multiply(color, scalar("Glow", 0., 420), -230, 360), ue.MaterialProperty.MP_EMISSIVE_COLOR)
    edit.recompile_material(mat)
    if not assets.save_loaded_asset(mat, False):
        raise RuntimeError("Cannot save " + path)

for entry in manifest:
    build(entry)
marker.write_text(str(len(manifest)), encoding="ascii")
ue.log("Aetherfall materials ready: " + str(len(manifest)))
