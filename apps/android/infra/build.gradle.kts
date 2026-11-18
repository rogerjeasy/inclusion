plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "app.inclusion.infra"
    compileSdk = 37
    defaultConfig { minSdk = 28 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests.isReturnDefaultValues = true }
}

// The sweep test reads every module's sources and the Remote Config template.
tasks.withType<Test>().configureEach {
    inputs.files(fileTree(rootProject.projectDir) { include("*/src/main/**/*.kt", "*/src/debug/**/*.kt", "*/src/release/**/*.kt") }).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../firebase/remoteconfig.template.json")).withPathSensitivity(PathSensitivity.RELATIVE)
}

// The only module allowed to import Firebase, network or crypto APIs (AGENTS.md §4.1). It
// implements the ports of :application.
dependencies {
    api(project(":application"))
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.ai)
    implementation(libs.firebase.ai.ondevice)
    implementation(libs.firebase.auth)
    implementation(libs.firebase.config)
    implementation(libs.firebase.firestore)
    implementation(libs.firebase.functions)
    implementation(libs.firebase.messaging)
    implementation(libs.firebase.appcheck.playintegrity)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play)
    implementation(libs.googleid)
    implementation(libs.tink.android)
    implementation(libs.health.connect)
    implementation("androidx.activity:activity:${libs.versions.activityCompose.get()}")
    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.coroutines.play.services)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.kotlinx.coroutines.test)
}
