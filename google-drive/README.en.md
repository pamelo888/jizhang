# Set up automatic backup to Google Drive

You only do this once. It takes about 10 minutes and needs a computer. After that, the app saves your records to your own Google Drive automatically.

**Use a separate Google account just for backups.** The easiest way to avoid mistakes is to open a private (incognito) window and sign in to that account only.

The script and its folders have Chinese names. `记账备份` means "record backup". You don't need to read Chinese to follow these steps.

## 1. Add the script

1. Open <https://script.google.com>, sign in with your backup account, and click **New project** at the top left.
2. In another tab, open [the backup script](Code.gs) and click the copy icon (**Copy raw file**) at the top right.
3. Go back to the project, delete everything in the editor, and paste.
4. Click the save icon (💾). Click **Untitled project** at the top left and rename it to `Jizhang backup`.

## 2. Deploy it

1. Click **Deploy** at the top right, then **New deployment**.
2. Click the gear next to **Select type** and choose **Web app**.
3. Set these two options carefully:
   - **Execute as**: choose **Me**.
   - **Who has access**: choose **Anyone**. Do not choose "Anyone with Google account", or the app can't save to it.
4. Click **Deploy**.

## 3. Give permission

1. Click **Authorize access** and choose your backup account.
2. You will see "Google hasn't verified this app". This is expected, because you just added the script yourself and it was not sent to Google for review. Click **Advanced**, then **Go to Jizhang backup**.
3. When asked for access to Google Drive, click **Allow**. If there are checkboxes, tick them.

> This permission covers the whole Drive, which is why you should use a separate account. Only do this for the project you just created yourself. If you see this warning anywhere else, don't continue.

## 4. Connect the app

1. After deploying, you will see a **URL** under **Web app** that ends in `/exec`. Click **Copy**. **This address is your connection code.**
2. Send it to yourself, for example with WhatsApp's "Message yourself", and copy it on your phone. Don't post it in a group or share a screenshot of it.
3. In the app, open **Settings** → **Automatic backup**, paste the connection code, and tap **Connect and back up**.
4. When it says **Everything is backed up**, you are done. In Drive you should see a folder called `记账备份` (the test version uses `记账测试备份`).

The test version and the main version can share one connection code. Their backups go into different folders.

## If something goes wrong

| What you see | What to do |
|---|---|
| Can't reach the backup script | Check that your phone is online. Then check that **Who has access** in step 2 is set to **Anyone** |
| The address ends in `/dev` | You copied the wrong one. Click **Deploy** → **Manage deployments** and copy the address ending in `/exec` |
| The script did not reply properly | Open the connection code in a private window on a computer. It should show `{"ok":true,"app":"jizhang-backup"}`. If it asks you to sign in, **Anyone** was not selected in step 2 |

## Change the connection code

Someone who sees your connection code can't see your records, but they could fill your Drive with junk files. Click **Deploy** → **Manage deployments**, **Archive** the old one, and create a new one as in step 2. Then disconnect in the app and paste the new code.

## Get your records back

Open [Google Drive](https://drive.google.com) with your backup account and go into `记账备份`. Open the newest folder whose name starts with `账本`, and download the file with the latest date. Then choose that file in **Backup and restore** in the app. On a new phone, tap **I have a backup file to restore** when you first open the app.

Photos are in the folder `照片` ("photos"), inside the same `账本` folder. Restore your records first, then download the whole `照片` folder. You get a zip file, which you don't need to unzip. In **Backup and restore**, tap **Recover photos** and choose it. If you have many photos, Google may split them into several zip files, and you can choose them all at once.
