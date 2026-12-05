-- I-83: gender and figure shape of the user's 3D mannequin, set in the profile settings
CREATE TYPE "BodySex" AS ENUM ('MALE', 'FEMALE');

ALTER TABLE "users" ADD COLUMN "sex" "BodySex",
ADD COLUMN "body_shape" JSONB;
