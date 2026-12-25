import UIKit
import WebKit
import Photos

/// The game and one map travel inside the app and are served to the web view from a private address. Other maps are downloaded once and kept.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        app.isIdleTimerDisabled = true
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = GameController()
        w.makeKeyAndVisible()
        window = w
        return true
    }
}

final class GameController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidLoad() {
        super.viewDidLoad()
        let back = UIColor(red: 0.078, green: 0.094, blue: 0.102, alpha: 1)
        view.backgroundColor = back
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(GameFiles(), forURLScheme: GameFiles.scheme)
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        let bridge = """
        window.PahadiIOS = { share: (t) => webkit.messageHandlers.app.postMessage({ share: String(t) }), photo: (b) => { webkit.messageHandlers.app.postMessage({ photo: b }); return true; }, store: () => true };
        """
        c.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        c.userContentController.add(self, name: "app")
        web = WKWebView(frame: view.bounds, configuration: c)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = back
        web.scrollView.backgroundColor = back
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.navigationDelegate = self
        web.uiDelegate = self
        view.addSubview(web)
        load()
    }

    private func load() {
        var u = "\(GameFiles.scheme)://\(GameFiles.host)/play.html"
        if let q = ProcessInfo.processInfo.environment["PAHADI_QUERY"] { u += "?" + q } // used by the automatic test only
        web.load(URLRequest(url: URL(string: u)!))
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any] else { return }
        if let t = d["share"] as? String {
            let s = UIActivityViewController(activityItems: [t], applicationActivities: nil)
            s.popoverPresentationController?.sourceView = view
            s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(s, animated: true)
        } else if let b = d["photo"] as? String, let q = Data(base64Encoded: b) {
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { s in
                guard s == .authorized || s == .limited else { return }
                PHPhotoLibrary.shared().performChanges({ PHAssetCreationRequest.forAsset().addResource(with: .photo, data: q, options: nil) }, completionHandler: nil)
            }
        }
    }

    /// Links to the outside open in the browser.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url, u.scheme != GameFiles.scheme, u.scheme != "about", u.scheme != "blob" else { return done(.allow) }
        if u.scheme == "https" || u.scheme == "mailto" { UIApplication.shared.open(u) }
        done(.cancel)
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url, u.scheme == "https" || u.scheme == "mailto" { UIApplication.shared.open(u) }
        return nil
    }

    /// Only our own page, only the microphone. iOS itself asks the player.
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler done: @escaping (WKPermissionDecision) -> Void) {
        done(o.host == GameFiles.host && type == .microphone ? .grant : .deny)
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() } // low memory: start again instead of a blank page
}
