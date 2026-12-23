# pwa-test-01

「Hello World」を表示し、ボタンを押すたびにクリック回数を1増やす静的なPWAです。ページを読み直すと回数は0に戻ります。実行時に必要なのはブラウザーだけです。

## Windowsで動かす

1. `index.html` のあるフォルダーをWindowsのPowerShellで開きます。
2. Python 3が入っていれば、次のコマンドでローカル確認用の静的サーバーを起動できます。

   ```powershell
   py -m http.server 8000 --bind 127.0.0.1
   ```

3. EdgeまたはChromeで [http://localhost:8000/](http://localhost:8000/) を開きます。開発者ツールのデバイス表示でiPhone相当の画面幅を確認できます。

Service Workerの確認には `localhost` またはHTTPSを使ってください。`index.html` を直接開く場合は画面とカウンターを確認できます。

## GitHub Pagesで公開する

1. GitHubで空の公開リポジトリを作ります。Git for Windowsを使い、`index.html` のあるフォルダーで以下を実行します。`GITHUB_USERNAME` と `REPOSITORY` は実際の名前に置き換えてください。

   ```powershell
   git init -b main
   git add index.html manifest.json sw.js icons README.md
   git commit -m "Add Hello World PWA"
   git remote add origin https://github.com/GITHUB_USERNAME/REPOSITORY.git
   git push -u origin main
   ```

2. リポジトリの **Settings → Pages** を開きます。**Build and deployment** の **Source** で **Deploy from a branch** を選び、ブランチとフォルダーに **main** と **/ (root)** を指定して **Save** を押します。
3. デプロイが完了したら、同じ画面の **Visit site** からHTTPSの公開URLを開きます。通常は `https://GITHUB_USERNAME.github.io/REPOSITORY/` です。

## iPhoneのホーム画面に追加する

1. SafariでGitHub PagesのHTTPSの公開URLを開きます。
2. 共有メニューから **ホーム画面に追加** を選びます。**Webアプリとして開く** が表示される場合はオンにして **追加** を押します。
3. ホーム画面の **Hello World** アイコンをタップし、画面の表示とカウンターを確認します。

オンラインで初めてページを開くと、Service Workerがファイルをキャッシュします。キャッシュが完了すれば、オフラインでもホーム画面から起動できます。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` | 画面、スタイル、カウンター処理 |
| `manifest.json` | ホーム画面に表示するアプリ名、起動方法、アイコン |
| `sw.js` | オフラインで起動するためのキャッシュ |
| `icons/` | iPhone用の180pxと、manifest用の192px・512pxのPNG |

キャッシュ対象のファイルを更新して公開するときは、`sw.js` の `CACHE_NAME` のバージョン番号も上げてください。
