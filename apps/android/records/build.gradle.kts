plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "app.inclusion.records"
    compileSdk = 37
    defaultConfig { minSdk = 28 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // The drug table, ZIP centroids and synthetic patients are shared with web and iOS
    // (packages/conformance/records, generated from the web records code and byte-checked there).
    sourceSets.getByName("main").assets.srcDir(rootProject.file("../../packages/conformance/records"))
    testOptions { unitTests.isReturnDefaultValues = true }
}

tasks.withType<Test>().configureEach {
    inputs.dir(rootProject.file("../../packages/conformance/records")).withPathSensitivity(PathSensitivity.RELATIVE)
}

dependencies {
    api(project(":domain"))
    api(libs.kotlinx.serialization.json)
    implementation(libs.health.connect)
    implementation(libs.kotlinx.coroutines.core)
    testImplementation(libs.kotlin.test)
}
