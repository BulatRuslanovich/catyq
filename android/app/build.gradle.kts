import com.android.build.api.variant.HostTestBuilder

plugins {
    id("com.android.application") version "9.4.1"
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.20"
    id("org.jetbrains.kotlin.plugin.serialization") version "2.4.20"
}

val releaseVersion =
    rootProject
        .file("../backend/Cargo.toml")
        .readLines()
        .single { it.startsWith("version=") }
        .substringAfter('=')
        .trim('"')

val (major, minor, patch) = releaseVersion.split('.').map(String::toInt)

require(minor in 0..99 && patch in 0..99)

android {
    namespace = "ru.catyq.app"
    compileSdk = 37
    sourceSets.getByName("test").resources.directories.add("../../fixtures/api")
    sourceSets.getByName("androidTest").assets.directories.add("../../fixtures/api")
    defaultConfig {
        applicationId = "ru.catyq.app"
        minSdk = 33
        targetSdk = 37
        versionCode = major * 10000 + minor * 100 + patch
        versionName = releaseVersion
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    signingConfigs {
        if (System.getenv("CATYQ_KEYSTORE") != null)
            create("catyq") {
                storeFile = file(System.getenv("CATYQ_KEYSTORE"))
                storePassword = System.getenv("CATYQ_KEY_PASSWORD")
                keyAlias = "catyq"
                keyPassword = storePassword
            }
    }
    buildTypes { getByName("release") { signingConfig = signingConfigs.findByName("catyq") } }
}

androidComponents {
    beforeVariants(selector().withBuildType("release")) { variant ->
        variant.hostTests[HostTestBuilder.UNIT_TEST_TYPE]?.enable = true
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.0")
    implementation("androidx.navigation:navigation-compose:2.10.2")
    implementation("androidx.datastore:datastore-preferences:1.2.1")
    implementation("com.squareup.okhttp3:okhttp:5.5.0")
    implementation("com.squareup.retrofit2:retrofit:3.0.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:2026.09.00"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("com.squareup.okhttp3:mockwebserver3:5.5.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
