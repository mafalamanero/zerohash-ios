import UIKit
import XCTest

@testable import ZerohashSDK

@MainActor
final class ContentTimeoutTests: XCTestCase {

    private var receivedEvents: [GenericEvent] = []

    private func makeLoadedController() -> IntegrationsWebViewController {
        let controller = IntegrationsWebViewController(
            appIdentifier: "crypto-withdrawals",
            jwt: "a.b.c",
            environment: .sandbox,
            theme: .light,
            appRedirectUrl: nil,
            callbacks: IntegrationsWebViewCallbacks(onEvent: { [weak self] event in
                self?.receivedEvents.append(event)
            })
        )
        controller.loadViewIfNeeded()
        return controller
    }

    private func sendContentTimeout(to controller: IntegrationsWebViewController) {
        let handler = IntegrationsWebViewMessageHandler(
            jwt: "a.b.c", theme: .light, appRedirectUrl: nil, environment: .sandbox)
        handler.delegate = controller
        handler.handleMessage(
            type: "content-timeout",
            jsonObject: [
                "type": "content-timeout", "component": "zerohash-crypto-withdrawals", "timeout": 5000,
            ],
            jsonString: "")
    }

    private func buttons(in view: UIView) -> [UIButton] {
        view.subviews.flatMap { subview -> [UIButton] in
            if let button = subview as? UIButton {
                return [button]
            }
            return buttons(in: subview)
        }
    }

    private func retryButtons(in controller: IntegrationsWebViewController) -> [UIButton] {
        buttons(in: controller.view).filter { $0.title(for: .normal) == "Retry" }
    }

    func testContentTimeoutShowsRetryAndStillReachesOnEvent() {
        let controller = makeLoadedController()
        XCTAssertTrue(retryButtons(in: controller).isEmpty)

        sendContentTimeout(to: controller)

        XCTAssertEqual(retryButtons(in: controller).count, 1)
        XCTAssertEqual(receivedEvents.map(\.type), ["content-timeout"])
        XCTAssertEqual(receivedEvents.first?.getString("component"), "zerohash-crypto-withdrawals")
        XCTAssertNil(receivedEvents.first?.data["type"])
    }

    func testResetForRetryRemovesRetryAndKeepsTheCloseButton() {
        let parentView = UIView()
        let loadingManager = WebViewLoadingManager(parentView: parentView, theme: .light)
        loadingManager.setupLoadingView(in: UITraitCollection())
        let buttonCountBeforeError = buttons(in: parentView).count
        loadingManager.showError(in: UITraitCollection())

        loadingManager.resetForRetry()

        XCTAssertFalse(buttons(in: parentView).contains { $0.title(for: .normal) == "Retry" })
        XCTAssertEqual(buttons(in: parentView).count, buttonCountBeforeError)
    }
}
