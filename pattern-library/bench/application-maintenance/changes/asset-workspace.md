# Change: lending

The application is in use. Now the teams also want to note who has borrowed something. `REQUIREMENTS.md` describes the
application as it is and still holds completely; this page describes what is added.

1. An asset also has `lentTo`: text, at most 60 characters after trimming, empty when it is not lent. Every answer that holds an asset holds
   it, and `changes` may hold it, under the same rules as the other values: refused as a whole with 400 when it is wrong, one
   audit entry with the field `lentTo`.
2. `GET /api/assets` also takes `lent=yes` or `lent=no` and then answers only the assets that are lent, or only those that are not, also
   together with `q`. Any other value is answered with 400. `q` still looks at name and notes only.
3. `/assets/<id>` has the field `Lent to`. It saves itself, fails, is tried again and meets the changes of others like the other fields.
   While an asset is lent, editors and admins also have the button `Returned`, which empties the field; that saves itself too.
4. On `/` the `li` of a lent asset also shows `Lent to <name>`. A select labelled `Show` offers `All`, `Lent` and `Here` and limits the list to
   all assets, those that are lent, or those that are not, together with `Search`. When nothing fits the page says `No assets found`.
5. There are folders `DATA_DIR` stored by the application as it is now. The changed application starts with them: every asset is there
   with its values and its version, not lent, the audit is complete, and everything can be changed as before.
