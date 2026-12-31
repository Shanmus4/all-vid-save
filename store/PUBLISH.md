# How to publish All Vid Save on the Chrome Web Store

Written 1 Jan 2027 from Google's own pages (links at the end). Do the steps in order. Nothing here needs money except step 2.

## What you are publishing, in plain words
- **The store version** is the same code as GitHub, with two differences made by the build script: YouTube is left out, and the development `key` line is removed from the manifest. The store requires both. (Video DownloadHelper's own Chrome page says it does not support YouTube for the same reason, so it is not an exception that other extensions get.)
- **The helper** is not in the store. Chrome extensions cannot run programs on your Mac, so people install the helper from GitHub. This is the part most likely to be questioned in review. See "Risks" below.

## Step 0. What is already done for you
- Store zip: made by `node tools/build-store.mjs` into `dist/`.
- Listing text, permission reasons, test instructions: [listing.md](listing.md).
- Pictures: `store/images/` (4 screenshots, small tile, marquee). The 128 px icon is inside the zip.
- Privacy policy: [../PRIVACY.md](../PRIVACY.md). It must be reachable on the internet, so push it to GitHub first (step 1).

## Step 1. Push to GitHub and publish the helper zip
1. Push the project (already done when you read this, if the commit is on GitHub).
2. On GitHub: open the repository, press **Releases**, then **Draft a new release**. Tag it `v0.5.0`. Attach `dist/all-vid-save-helper-0.5.0.zip`. Press **Publish release**.
3. Check that https://github.com/Shanmus4/all-vid-save/blob/main/PRIVACY.md opens when you are signed out.

## Step 2. Register as a Chrome Web Store developer (one time)
1. Open https://chrome.google.com/webstore/devconsole and sign in with a Google account. Google suggests a separate email only for this, because you cannot change the email later.
2. Accept the developer agreement and pay the one time registration fee (Google's page does not list the amount; the dashboard shows it).
3. Fill in the account page: publisher name, contact email, and verify the email. If you are in the EU you also declare whether you are a trader. A new publisher can have at most 2 published extensions.

## Step 3. Upload the zip
1. Dashboard, **Add new item**, **Choose file**, pick `dist/all-vid-save-store-0.5.0.zip`, **Upload**.
2. If it complains about the manifest, send me the message.
3. Note the **Item ID** (32 letters) shown for the item. This is the extension's ID in the store.

## Step 4. Tell the helper about the store ID (important, or Save will not work for store users)
The helper only accepts the extension IDs written in `helper/extension_id.txt`. Store installs get a new ID.
1. Add the Item ID from step 3 as a new line in `helper/extension_id.txt`, below the existing line.
2. Run `node tools/build-store.mjs` again and publish the new helper zip on the release from step 1. (Or ask me to do the file change and the push.)
3. Anyone who already has the helper runs `bash helper/install_helper.sh` once more.

## Step 5. Fill in the Store listing tab
Copy from [listing.md](listing.md): detailed description, category (Tools), language, homepage URL, support URL. Upload the images from `store/images/`: 4 screenshots, small tile (440 x 280), marquee (1400 x 560). Leave "Mature content" off.

## Step 6. Fill in the Privacy practices tab
Copy from [listing.md](listing.md): single purpose, one reason for each permission, "no remote code", data use boxes, the three certifications, and the privacy policy URL. These must match the privacy policy and how the extension really behaves, or it can be removed later.

## Step 7. Distribution tab
Free. Public. All regions (or pick regions). Visibility: Public. (Unlisted is possible if you want only people with the link while you test.)

## Step 8. Test instructions tab
Paste the "Test instructions" block from [listing.md](listing.md). Reviewers will try it, and it tells them how to install the helper.

## Step 9. Submit
Press **Submit for review**. Keep the box ticked to publish automatically after approval, or untick it to publish by hand later. Review usually takes from a few days to a few weeks for a new publisher; Google says the time depends on the item. You get an email when it is published or rejected.

## Step 10. After it is live
- Put the store link into README.md (the line that says "Link goes here when it is live") and into `extension/src/about.js` if you want it in Settings.
- For each new version: raise the version in `extension/manifest.json`, run `node tools/build-store.mjs`, upload the new zip under **Package**, **Upload new package**, submit.

## Risks (honest list)
1. **The helper.** Google's quality rules do not allow "functionality that is not directly provided by the extension". All Vid Save finds videos, shows sizes and talks to a helper that saves. A reviewer could say the saving is not in the extension. The test instructions and the listing say this openly, which is the best defence. If rejected for this, the reply will say so, and the GitHub install remains available.
2. **Copyright rule.** Google's policy says not to "encourage, facilitate, or enable the unauthorized access, download, or streaming of copyrighted content". The listing says public videos only, no DRM, no logins, and tells people to respect rights. Do not add screenshots, wording or examples that show a specific streaming service, a film or a TV show.
3. **Broad access.** "All sites" access draws closer review. The reasons in listing.md are specific; keep them.
4. **YouTube.** If a future version turns YouTube back on in the store build, expect removal. The build script and tests keep it out.
5. **Names.** The name does not use "YouTube", "Google" or any brand. Keep it that way.

## Links used
- Program policies: https://developer.chrome.com/docs/webstore/program-policies/policies
- Register: https://developer.chrome.com/docs/webstore/register
- Publish: https://developer.chrome.com/docs/webstore/publish
- Listing fields: https://developer.chrome.com/docs/webstore/cws-dashboard-listing
- Privacy fields: https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- Image sizes: https://developer.chrome.com/docs/webstore/images
