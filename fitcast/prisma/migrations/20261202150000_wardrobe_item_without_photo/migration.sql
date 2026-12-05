-- I-84: an item can be added by type and colour only (no photo), and with any colour from the colour picker
ALTER TABLE "wardrobe_items" ALTER COLUMN "image_url" DROP NOT NULL,
ADD COLUMN "color_hex" TEXT;
