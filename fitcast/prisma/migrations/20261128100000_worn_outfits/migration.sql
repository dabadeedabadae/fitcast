-- CreateTable
CREATE TABLE "worn_outfits" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "outfit_key" TEXT NOT NULL,
    "item_ids" TEXT[],
    "worn_on" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worn_outfits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "worn_outfits_user_id_worn_on_idx" ON "worn_outfits"("user_id", "worn_on");

-- CreateIndex
CREATE UNIQUE INDEX "worn_outfits_user_id_outfit_key_worn_on_key" ON "worn_outfits"("user_id", "outfit_key", "worn_on");

-- AddForeignKey
ALTER TABLE "worn_outfits" ADD CONSTRAINT "worn_outfits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
