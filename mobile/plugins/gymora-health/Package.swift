// swift-tools-version: 5.9
import PackageDescription

// Local Capacitor plugin of the Gymora app. `npx cap sync ios` points the Capacitor dependency
// at the @capacitor/ios package installed in node_modules.
let package = Package(
    name: "GymoraHealth",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "GymoraHealth", targets: ["GymoraHealthPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../../ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "GymoraHealthPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios")
            ],
            path: "ios/Sources/GymoraHealthPlugin"
        )
    ]
)
