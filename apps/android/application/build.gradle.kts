// Use cases and ports (mirror apps/web/src/application). No Firebase, network or crypto here: infra
// implements the ports, and the UI only talks to this module.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "app.inclusion.application"
    compileSdk = 37
    defaultConfig { minSdk = 28 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.withType<Test>().configureEach {
    inputs.dir(rootProject.file("../../packages/conformance")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../eval/results/report-card.json")).withPathSensitivity(PathSensitivity.RELATIVE)
}

dependencies {
    api(project(":records"))
    api(libs.kotlinx.coroutines.core)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.kotlinx.coroutines.test)
}
