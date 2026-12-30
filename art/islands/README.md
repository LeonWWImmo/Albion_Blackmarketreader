# The rooms of Islands

The pictures behind the bank, the battle trophies and the ranking (`ui/public/picture/islands/`) are rendered with
[Blender](https://www.blender.org) 4.5. Models and textures come from [Poly Haven](https://polyhaven.com) (CC0), the rest is
built by these scripts. Run them in this folder; downloads and results land in `out/`, `tex/`, `hdr/` and `mod/`, which are not in the repository.

```
node get.mjs antique_estoc,brass_candleholders,brass_goblets,brass_vase_01,brass_vase_03,gothic_statue,horse_statue_01,kite_shield,large_iron_gate,lion_head,ornate_medieval_dagger,ornate_medieval_mace,ornate_war_hammer,treasure_chest,wooden_barrels_01,wooden_candlestick castle_brick_07,castle_wall_slates,concrete_floor_worn_001,granite_wall,large_floor_tiles_02,marble_01,medieval_blocks_03,medieval_blocks_05,monastery_stone_floor,rock_wall_12,sandstone_cracks,stone_wall_04,velour_velvet brown_photostudio_02,sepulchral_chapel_basement
node coin.mjs; node medal.mjs                                     # the coin's and the medals' faces
blender -b --python pile.py -- n=70 r=0.55 h=0 out=p1   # coins fall on a heap
blender -b --python pile.py -- n=420 r=1 h=0.28 out=p2
blender -b --python pile.py -- n=1300 r=1.45 h=0.62 out=p3
blender -b --python pile.py -- n=2400 r=1.95 h=1.05 out=p4
blender -b --python pile.py -- n=3800 r=2.5 h=1.5 out=p5
blender -b --python vault.py -- k=0.8 spp=110 level=4 fire=1      # treasury 0 to 5; podium=1 name=podium: the ranking
blender -b --python hall.py -- spp=110 fire=1                     # phone=1: the upright one for phones
blender -b --python medal.py -- kind=crown metal=gold px=400      # swords or crown
node stills.mjs                                                   # -> AVIF and WebP for the page
```
