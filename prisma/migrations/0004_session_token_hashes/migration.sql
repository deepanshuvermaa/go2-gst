UPDATE "Session"
SET "token" = encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE length("token") <> 64;
