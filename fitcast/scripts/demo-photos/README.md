# Demo wardrobe

80 garments for `npm run seed:demo`, 20 per season (in this order in `items.json`: spring, summer, autumn, winter), and a
pair of shoes. Source: **Clothing dataset** by Alexey Grigorev
(https://github.com/alexeygrigorev/clothing-dataset), licence **CC0 1.0** (`LICENSE-CC0.txt`). File names are the first
8 characters of the dataset's image id.

Only types that have a 3D model (shoes are the pair the mannequin wears, in the item's colour). `<id>.jpg` is the garment
cut out of its photo, `<id>.texture.jpg` and the packages in `items.json` were computed by the site's own recognition
(`frontend/lib/garment/analyze.ts`); type, colour and fit were checked by eye. Packages the recognition is unsure about
keep `needsReview: true`.
