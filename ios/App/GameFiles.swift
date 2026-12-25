import Foundation
import WebKit

/// Serves pahadi://game/… from the app. A map that is not in the app comes from the game's site the first time and from the device after that.
final class GameFiles: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    static let scheme = "pahadi", host = "game"
    private let site = URL(string: "https://pallavsharmaofficial.github.io/PahadiGear/")!
    private let root = Bundle.main.resourceURL!.appendingPathComponent("game").standardizedFileURL
    private let store: URL = {
        var u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("maps")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true
        try? u.setResourceValues(v)
        return u
    }()
    private lazy var net = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
    private struct Job { let task: WKURLSchemeTask; let file: URL; var data = Data() }
    private var jobs: [Int: Job] = [:]
    private var live = Set<ObjectIdentifier>()
    private let names: Set<String> = ["map.json", "height.bin", "far.bin", "cover.bin", "farcover.bin", "town.bin", "names.json", "sat.jpg"]

    func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
        live.insert(ObjectIdentifier(t))
        guard let u = t.request.url, let c = URLComponents(url: u, resolvingAgainstBaseURL: false) else { return fail(t) }
        let q = Dictionary((c.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        if c.path == "/__maps" { return answer(t, u, 200, "application/json", saved(remove: q["remove"])) }
        let f = root.appendingPathComponent(c.path).standardizedFileURL
        if f.path.hasPrefix(root.path + "/"), let d = try? Data(contentsOf: f, options: .mappedIfSafe) { return answer(t, u, 200, mime(f.pathExtension), d) }
        // maps/<id>/<file>?v=<version>
        let p = c.path.split(separator: "/").map(String.init)
        guard p.count == 3, p[0] == "maps", plain(p[1]), names.contains(p[2]), let v = q["v"], plain(v) else { return answer(t, u, 404, "text/plain", Data()) }
        let dir = store.appendingPathComponent(p[1]).appendingPathComponent(v), file = dir.appendingPathComponent(p[2])
        if let d = try? Data(contentsOf: file, options: .mappedIfSafe) { return answer(t, u, 200, mime(file.pathExtension), d) }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var s = URLComponents(url: site.appendingPathComponent("maps/\(p[1])/\(p[2])"), resolvingAgainstBaseURL: false)!
        s.queryItems = [URLQueryItem(name: "v", value: v)]
        let k = net.dataTask(with: s.url!)
        jobs[k.taskIdentifier] = Job(task: t, file: file)
        k.resume()
    }

    func webView(_ w: WKWebView, stop t: WKURLSchemeTask) {
        live.remove(ObjectIdentifier(t))
        for (k, j) in jobs where j.task === t { jobs[k] = nil; net.getAllTasks { $0.first { $0.taskIdentifier == k }?.cancel() } }
    }

    private func plain(_ s: String) -> Bool { !s.isEmpty && s.count < 40 && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") } }

    /// The maps on the device as {"id": "version"}, only complete ones.
    private func saved(remove: String?) -> Data {
        let fm = FileManager.default
        if let r = remove, plain(r) { try? fm.removeItem(at: store.appendingPathComponent(r)) }
        var o: [String: String] = [:]
        for id in (try? fm.contentsOfDirectory(atPath: store.path)) ?? [] {
            let d = store.appendingPathComponent(id)
            for v in (try? fm.contentsOfDirectory(atPath: d.path)) ?? [] where names.isSubset(of: Set((try? fm.contentsOfDirectory(atPath: d.appendingPathComponent(v).path)) ?? [])) { o[id] = v }
        }
        return (try? JSONSerialization.data(withJSONObject: o)) ?? Data("{}".utf8)
    }

    // MARK: answers. Nothing may be sent to a task that was stopped.
    private func head(_ u: URL, _ code: Int, _ type: String, _ n: Int64) -> HTTPURLResponse {
        var h = ["Content-Type": type, "Cache-Control": "no-cache"]
        if n >= 0 { h["Content-Length"] = String(n) }
        return HTTPURLResponse(url: u, statusCode: code, httpVersion: "HTTP/1.1", headerFields: h)!
    }
    private func answer(_ t: WKURLSchemeTask, _ u: URL, _ code: Int, _ type: String, _ d: Data) {
        guard live.remove(ObjectIdentifier(t)) != nil else { return }
        t.didReceive(head(u, code, type, Int64(d.count))); t.didReceive(d); t.didFinish()
    }
    private func fail(_ t: WKURLSchemeTask) { if live.remove(ObjectIdentifier(t)) != nil { t.didFailWithError(URLError(.cannotLoadFromNetwork)) } }

    func urlSession(_ s: URLSession, dataTask k: URLSessionDataTask, didReceive r: URLResponse, completionHandler done: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let j = jobs[k.taskIdentifier], live.contains(ObjectIdentifier(j.task)), let u = j.task.request.url, (r as? HTTPURLResponse)?.statusCode == 200 else {
            if let j = jobs.removeValue(forKey: k.taskIdentifier) { fail(j.task) }
            return done(.cancel)
        }
        j.task.didReceive(head(u, 200, mime(j.file.pathExtension), -1)) // the size on the wire is the packed one
        done(.allow)
    }
    func urlSession(_ s: URLSession, dataTask k: URLSessionDataTask, didReceive d: Data) {
        guard let j = jobs[k.taskIdentifier], live.contains(ObjectIdentifier(j.task)) else { return }
        jobs[k.taskIdentifier]!.data.append(d)
        j.task.didReceive(d)
    }
    func urlSession(_ s: URLSession, task k: URLSessionTask, didCompleteWithError e: Error?) {
        guard let j = jobs.removeValue(forKey: k.taskIdentifier) else { return }
        if e != nil { return fail(j.task) }
        try? j.data.write(to: j.file, options: .atomic)
        if live.remove(ObjectIdentifier(j.task)) != nil { j.task.didFinish() }
    }

    private func mime(_ e: String) -> String {
        switch e.lowercased() {
        case "html": return "text/html"
        case "js": return "text/javascript"
        case "css": return "text/css"
        case "json", "webmanifest": return "application/json"
        case "jpg": return "image/jpeg"
        case "png": return "image/png"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}
